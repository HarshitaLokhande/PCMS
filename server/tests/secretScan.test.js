const { findSecrets, SECRET_PATTERNS } = require('../scripts/secretPatterns');
const { scanText } = require('../scripts/scanSecrets');

describe('findSecrets (D285)', () => {
  test('exports named patterns', () => {
    expect(Array.isArray(SECRET_PATTERNS)).toBe(true);
    expect(SECRET_PATTERNS.length).toBeGreaterThan(0);
    for (const pattern of SECRET_PATTERNS) {
      expect(pattern).toEqual(
        expect.objectContaining({
          name: expect.any(String),
          regex: expect.any(RegExp),
        })
      );
    }
  });

  test('matches a MongoDB connection string with a password built from parts', () => {
    const scheme = ['mongo', 'db+srv'].join('');
    const user = ['load', 'user'].join('');
    const pass = ['s3cret', 'Pass99'].join('');
    const host = ['cluster', '.example.com'].join('');
    const text = `${scheme}://${user}:${pass}@${host}/pcms_dev`;
    const names = findSecrets(text);
    expect(names).toContain('mongodb_connection_string');
    expect(names.every((n) => typeof n === 'string')).toBe(true);
    expect(names.some((n) => n.includes('@') || n.includes(pass))).toBe(false);
  });

  test('matches JWT_SECRET, SMTP_PASS, SEED_DEMO_PASSWORD and MONGODB_URI real values', () => {
    const jwtVal = ['real-jwt-secret-', 'abcdefghijklmnop'].join('');
    const smtpVal = ['smtp-pass-', 'abcdefgh'].join('');
    const seedVal = ['demo-pass-', 'abcdefgh'].join('');
    const uriVal = ['mongodb://127.0.0.1:27017/', 'pcms_dev_real'].join('');

    expect(findSecrets(`JWT_SECRET=${jwtVal}`)).toContain('JWT_SECRET');
    expect(findSecrets(`SMTP_PASS=${smtpVal}`)).toContain('SMTP_PASS');
    expect(findSecrets(`SEED_DEMO_PASSWORD=${seedVal}`)).toContain('SEED_DEMO_PASSWORD');
    expect(findSecrets(`MONGODB_URI=${uriVal}`)).toContain('MONGODB_URI');
  });

  test('placeholders and short values do not match env assignments', () => {
    expect(findSecrets('JWT_SECRET=')).toEqual([]);
    expect(findSecrets('JWT_SECRET=changeme')).toEqual([]);
    expect(findSecrets('JWT_SECRET=your-secret-here')).toEqual([]);
    expect(findSecrets('JWT_SECRET=<secret>')).toEqual([]);
    expect(findSecrets('JWT_SECRET=xxxx')).toEqual([]);
    expect(findSecrets('JWT_SECRET=example')).toEqual([]);
    expect(findSecrets('JWT_SECRET=replace-me')).toEqual([]);
    expect(findSecrets('JWT_SECRET=short')).toEqual([]);
    expect(findSecrets('SMTP_PASS=')).toEqual([]);
    expect(findSecrets('MONGODB_URI=mongodb+srv://<db-user>:<db-password>@host/db')).toEqual([]);
  });

  test('matches a private key block header built from parts', () => {
    const begin = ['-----BEGIN ', 'RSA PRIVATE', ' KEY-----'].join('');
    expect(findSecrets(`${begin}\nabc`)).toContain('private_key_block');
  });

  test('matches a JWT-looking token built from base64url parts', () => {
    const header = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
    const payload = Buffer.from('{"sub":"1"}').toString('base64url');
    const sig = Buffer.from('signature-bytes').toString('base64url');
    const token = [header, payload, sig].join('.');
    expect(header.startsWith('eyJ')).toBe(true);
    expect(findSecrets(`Authorization: Bearer ${token}`)).toContain('jwt_token');
  });

  test('matches an AWS access key id built from parts', () => {
    const prefix = 'AKIA';
    const rest = ['ABCD', 'EFGH', 'IJKL', 'MNOP'].join('');
    const key = prefix + rest;
    expect(key).toHaveLength(20);
    expect(findSecrets(`aws_key=${key}`)).toContain('aws_access_key_id');
  });

  test('returns only names, never matched text', () => {
    const pass = ['hunter', '2secret'].join('');
    const text = `mongodb://admin:${pass}@db.example.com/pcms`;
    const names = findSecrets(text);
    expect(names).toEqual(['mongodb_connection_string']);
    const serialized = JSON.stringify(names);
    expect(serialized).not.toContain(pass);
    expect(serialized).not.toContain('admin');
  });
});

describe('scanText export (D285)', () => {
  test('scanSecrets exports scanText that reports only names', () => {
    expect(typeof scanText).toBe('function');
    const header = Buffer.from('{"alg":"none"}').toString('base64url');
    const payload = Buffer.from('{"x":1}').toString('base64url');
    const sig = ['sig', 'nature'].join('');
    const token = [header, payload, sig].join('.');
    const hits = scanText(`token=${token}`, 'fixture.txt');
    expect(hits).toEqual([{ label: 'fixture.txt', name: 'jwt_token' }]);
    expect(JSON.stringify(hits)).not.toContain(token);
  });
});
