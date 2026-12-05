const app = require('./app');

const port = Number(process.env.PORT || 3000);

app.listen(port, () => {
  console.log(`차근차근 공항이 포트 ${port}에서 실행 중입니다.`);
});
