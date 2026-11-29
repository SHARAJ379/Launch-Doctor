import { Resend } from 'resend';
const resend = new Resend(process.env.RESEND_API_KEY);
export const send = (to: string) => resend.emails.send({ from: 'Acme <hello@acme-notes.app>', to, subject: 'Welcome', html: '' });
