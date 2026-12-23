import { registerAs } from '@nestjs/config';

export default registerAs('meeting', () => ({
  dailyApiKey: process.env.DAILY_API_KEY || '',
}));
