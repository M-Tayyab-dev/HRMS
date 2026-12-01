import { DEFAULT_LETTER_TEMPLATES, DEFAULT_ROLE_PERMISSIONS, MODULES, PERMISSIONS as P, autoLetterValues, fillPlaceholders, issueLetterSchema, letterPlaceholders, letterTemplateSchema, permissionAllowed } from '@hrms/shared';
import { renderLetterPdf } from './letter.pdf';

describe('HR letter library', () => {
  it('has all 25 letters, each with a matching email', () => {
    expect(DEFAULT_LETTER_TEMPLATES).toHaveLength(25);
    expect(new Set(DEFAULT_LETTER_TEMPLATES.map((t) => t.key)).size).toBe(25);
    for (const t of DEFAULT_LETTER_TEMPLATES) {
      expect(letterTemplateSchema.safeParse({ ...t, isActive: true }).success).toBe(true);
      expect(t.emailBody).toContain('[Sender Name]');
      expect(t.emailSubject).toContain('[Company Name]');
    }
  });

  it('contains no company-specific details from the source packs and no nested placeholders', () => {
    for (const t of DEFAULT_LETTER_TEMPLATES) {
      const all = `${t.subject}\n${t.body}\n${t.emailSubject}\n${t.emailBody}`;
      expect(all).not.toMatch(/echonet|moon arif|umair|130,000|10-11-2026/i);
      expect(all).not.toMatch(/\[[^\]]*\[/);
    }
  });
});

describe('placeholders', () => {
  it('lists each placeholder once, in order', () => {
    expect(letterPlaceholders('Dear [First Name], on [Issue Date]', 'From [Company Name] to [first name]? [First Name]')).toEqual(['First Name', 'Issue Date', 'Company Name', 'first name']);
  });

  it('fills values case-insensitively and leaves unknown or empty ones visible', () => {
    expect(fillPlaceholders('Dear [first name], [Deadline] [Issue]', { 'First Name': 'Ayesha', Deadline: '', Issue: '  ' })).toBe('Dear Ayesha, [Deadline] [Issue]');
  });

  it('fills employee, company and sender details automatically', () => {
    const v = autoLetterValues({
      company: { name: 'Ecomalign' },
      employee: { fullName: 'Muhammad Tayyab Khan', employeeCode: 'EMP-0007', email: 'mt@ecomalign.com', designation: 'Developer', departmentName: 'IT', joiningDate: '2 March 2025', exitDate: null, managerName: 'Qasim Omer' },
      sender: { name: 'Hina HR', title: 'HR Manager', email: 'hina@ecomalign.com' },
      templateName: 'Experience Letter',
      issueDate: '1 December 2026',
    });
    const t = DEFAULT_LETTER_TEMPLATES.find((x) => x.key === 'EXPERIENCE')!;
    const body = fillPlaceholders(t.body, v);
    expect(body).toContain('This is to certify that Muhammad Tayyab Khan, Employee ID EMP-0007, was employed with Ecomalign from 2 March 2025');
    expect(body.startsWith('Dear Muhammad,')).toBe(true);
    // Not known automatically: still to be completed by HR.
    expect(letterPlaceholders(body)).toEqual(expect.arrayContaining(['Last Working Date', 'Location', 'Responsibility 1']));
    expect(fillPlaceholders(t.emailBody, v)).toContain('Hina HR\nHR Manager\nEcomalign');
  });

  it('issue requests need an idempotency key', () => {
    const base = { templateId: '11111111-1111-4111-8111-111111111111', employeeId: '22222222-2222-4222-8222-222222222222', subject: 'S', body: 'B', emailSubject: 'E', emailBody: 'EB' };
    expect(issueLetterSchema.safeParse(base).success).toBe(false);
    expect(issueLetterSchema.safeParse({ ...base, requestKey: 'abc' }).success).toBe(false);
    expect(issueLetterSchema.safeParse({ ...base, requestKey: 'a1b2c3d4e5f6' }).success).toBe(true);
  });
});

describe('plan & role access', () => {
  it('is a plan module; its permissions only work when the plan includes it', () => {
    expect(MODULES).toContain('HR_LETTERS');
    expect(permissionAllowed(P.LETTERS_ISSUE, ['COMPLIANCE'])).toBe(false);
    expect(permissionAllowed(P.LETTERS_ISSUE, ['HR_LETTERS'])).toBe(true);
  });

  it('HR and Operations issue letters by default; Team Leads and employees do not', () => {
    expect(DEFAULT_ROLE_PERMISSIONS.HR).toEqual(expect.arrayContaining([P.LETTERS_ISSUE, P.LETTERS_TEMPLATES_MANAGE]));
    expect(DEFAULT_ROLE_PERMISSIONS.OPERATIONS).toEqual(expect.arrayContaining([P.LETTERS_ISSUE, P.LETTERS_TEMPLATES_MANAGE]));
    expect(DEFAULT_ROLE_PERMISSIONS.TEAM_LEAD).not.toContain(P.LETTERS_ISSUE);
    expect(DEFAULT_ROLE_PERMISSIONS.EMPLOYEE).not.toContain(P.LETTERS_ISSUE);
    expect(DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN).toContain(P.LETTERS_ISSUE);
  });
});

describe('letter PDF', () => {
  const base = { company: 'Ecomalign', referenceNo: 'LTR-2026-0001', issueDate: '1 December 2026', recipientName: 'Ayesha Khan', employeeCode: 'EMP-0001', subject: 'Offer of employment — Developer', senderName: 'Hina HR', senderTitle: 'HR Manager' };
  it('renders the offer letter with headings and detail rows', async () => {
    const t = DEFAULT_LETTER_TEMPLATES.find((x) => x.key === 'EMPLOYMENT_OFFER')!;
    const pdf = await renderLetterPdf({ ...base, body: t.body });
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });
  it('flows long letters onto more pages', async () => {
    const long = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1}. ${'Lorem ipsum dolor sit amet. '.repeat(8)}`).join('\n\n');
    const pdf = await renderLetterPdf({ ...base, body: long, draft: true });
    const pages = (pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThan(2);
  });
});
