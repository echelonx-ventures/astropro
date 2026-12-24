import { ContactService } from './contact.service';

const mail = { setApiKey: jest.fn(), send: jest.fn() };
jest.mock('@sendgrid/mail', () => ({ MailService: jest.fn(() => mail) }));

const make = (values: Record<string, string>) => new ContactService({ get: (key: string) => values[key] } as any);
const configured = { 'email.sendgridApiKey': 'key', 'email.supportEmail': 'help@site.test', 'email.fromEmail': 'no-reply@site.test' };
const body = { email: 'bo@mail.test', message: 'Hello <b>there</b>' };

describe('ContactService', () => {
  beforeEach(() => jest.resetAllMocks());

  it('emails support, and lets them reply to the sender', async () => {
    await expect(make(configured).send(body)).resolves.toEqual({ sent: true });
    expect(mail.send).toHaveBeenCalledTimes(1);
    const sent = mail.send.mock.calls[0][0];
    expect(sent).toMatchObject({ to: 'help@site.test', replyTo: 'bo@mail.test', from: { email: 'no-reply@site.test' } });
    expect(sent.text).toContain(body.message);
    expect(sent.html).toBeUndefined();
  });

  it('never claims success when the message went nowhere', async () => {
    await expect(make({ ...configured, 'email.supportEmail': '' }).send(body)).rejects.toThrow('could not be sent');
    await expect(make({ ...configured, 'email.sendgridApiKey': '' }).send(body)).rejects.toThrow('could not be sent');
    expect(mail.send).not.toHaveBeenCalled();
    mail.send.mockRejectedValue(new Error('down'));
    await expect(make(configured).send(body)).rejects.toThrow('could not be sent');
  });
});
