const fs = require('node:fs/promises');
const path = require('node:path');
const { parse } = require('yaml');
const pool = require('../server/db');
const { embedTexts } = require('../server/services/openai');

const root = path.join(__dirname, '..');
const guides = path.join(root, 'server', 'data', 'guides');
const originalFiles = ['baggage-rules.md', 'icn-departure.md', 'self-checkin.md', 'esim-guide.md', 'japan-entry.md'];

async function guideFiles() {
  try {
    const files = (await fs.readdir(guides, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
      .map((entry) => path.join(guides, entry.name));
    if (!files.length) throw new Error('안내 문서 폴더에 Markdown 파일이 없어요.');
    return files.sort();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return originalFiles.map((file) => path.join(root, file));
  }
}

function parseGuide(raw, file) {
  const frontMatter = raw.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n')
    .match(/^---[ \t]*\n([\s\S]+?)\n---[ \t]*\n([\s\S]*)$/);
  if (!frontMatter) throw new Error(`${file}의 YAML 출처 정보를 찾을 수 없어요.`);

  // Preserve the original files while accepting colons in their unquoted Korean metadata.
  const yaml = frontMatter[1].replace(/^(\s*(?:-\s+)?(?:기관|title|주의):[ \t]+)([^"'|>\n][^\n]*:[ \t]+[^\n]*)$/gm,
    (_, key, value) => key + JSON.stringify(value));
  const { title, sources, '확인 날짜': verifiedOn } = parse(yaml) ?? {};
  if (typeof title !== 'string' || !title.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(verifiedOn)
    || !Array.isArray(sources) || !sources.length
    || sources.some((source) => typeof source?.기관 !== 'string' || !source.기관.trim()
      || typeof source.url !== 'string' || !/^https?:\/\/\S+$/.test(source.url))) {
    throw new Error(`${file}의 제목, 기관, URL 또는 확인 날짜를 확인해 주세요.`);
  }
  const body = frontMatter[2];
  const headings = [...body.matchAll(/^##[ \t]+(.+)$/gm)];
  if (!headings.length) throw new Error(`${file}에 ## 제목으로 시작하는 본문이 없어요.`);
  const metadata = {
    source_file: file,
    document_title: title.trim(),
    source_organization: sources[0].기관.trim(),
    source_url: sources[0].url,
    verified_on: verifiedOn,
    sources: sources.map((source) => ({ organization: source.기관.trim(), url: source.url })),
  };
  return headings.map((heading, chunk_number) => ({
    ...metadata,
    chunk_number,
    content: body.slice(heading.index, headings[chunk_number + 1]?.index).trim(),
  }));
}

async function indexGuides() {
  if (!pool) throw new Error('DATABASE_URL을 설정해 주세요.');
  const files = await guideFiles();
  const documents = await Promise.all(files.map(async (file) =>
    parseGuide(await fs.readFile(file, 'utf8'), path.basename(file))));
  const chunks = documents.flat();
  for (let offset = 0; offset < chunks.length; offset += 32) {
    const batch = chunks.slice(offset, offset + 32);
    const embeddings = await embedTexts(batch.map(({ document_title, content }) => `${document_title}\n${content}`));
    batch.forEach((chunk, index) => { chunk.embedding = embeddings[index]; });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE guide_documents IN SHARE ROW EXCLUSIVE MODE');
    await client.query('DELETE FROM guide_documents');
    await client.query(`
      INSERT INTO guide_documents (source_file, document_title, source_organization, source_url,
        verified_on, sources, chunk_number, content, embedding)
      SELECT source_file, document_title, source_organization, source_url,
        verified_on, sources, chunk_number, content, embedding::vector
      FROM jsonb_to_recordset($1::jsonb) AS records(
        source_file text, document_title text, source_organization text, source_url text,
        verified_on date, sources jsonb, chunk_number integer, content text, embedding text
      )
    `, [JSON.stringify(chunks)]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  console.log(`문서 ${files.length}개, 조각 ${chunks.length}개 저장`);
}

if (require.main === module) {
  indexGuides().catch((error) => {
    console.error('안내 문서 색인 실패:', error.message);
    process.exitCode = 1;
  }).finally(() => pool?.end());
}

module.exports = { indexGuides };
