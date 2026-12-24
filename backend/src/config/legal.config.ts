import { registerAs } from '@nestjs/config';

/** Who runs the main platform. What is saved under its details counts first. */
export default registerAs('legal', () => ({
  legalName: process.env.LEGAL_NAME || '',
  address: process.env.LEGAL_ADDRESS || '',
  contactEmail: process.env.LEGAL_EMAIL || '',
  law: process.env.LEGAL_JURISDICTION || '',
  complaintsOfficer: process.env.LEGAL_COMPLAINTS_OFFICER || '',
}));
