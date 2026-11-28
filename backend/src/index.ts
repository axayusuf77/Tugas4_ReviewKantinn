import 'dotenv/config';
import { createApp } from './app.ts';

const PORT: number = Number(process.env.PORT ?? 3000);
const app = createApp();

app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});
