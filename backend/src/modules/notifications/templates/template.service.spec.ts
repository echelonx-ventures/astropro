import { ConfigService } from '@nestjs/config';
import { TemplateService, textOn } from './template.service';

const make = (app: object) => new TemplateService(new ConfigService({ app: { frontendUrl: 'https://a.test', ...app } }));
const EMAILS = ['welcome', 'password-reset', 'verify-email', 'appointment-reminder', 'booking-confirmation', 'payment-receipt'];

describe('emails', () => {
  it.each(EMAILS)('%s has the name and colour of the site', (template) => {
    const html = make({ name: 'Star Path', brandColor: '#ffcc00' }).render(template, { firstName: 'Asha' });
    expect(html).toContain('Star Path');
    expect(html).toContain('background: #ffcc00');
    expect(html).not.toMatch(/#4f46e5|\{\{/i);
  });

  it('has a standard colour without one', () => {
    expect(make({ name: 'Star Path' }).render('welcome', {})).toContain('background: #4f46e5');
  });

  it('writes text that can be read on the colour', () => {
    expect([textOn('#ffcc00'), textOn('#ffffff'), textOn('#112233'), textOn('#4f46e5')]).toEqual(['#111827', '#111827', '#ffffff', '#ffffff']);
  });
});
