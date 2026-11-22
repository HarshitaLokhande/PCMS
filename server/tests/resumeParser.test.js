const { execFileSync } = require('child_process');
const path = require('path');
const { parseResumePdf } = require('../src/utils/resumeParser');

describe('parseResumePdf', () => {
  it('rejects non-PDF magic bytes with NOT_PDF', async () => {
    await expect(parseResumePdf(Buffer.from('not a pdf'))).rejects.toMatchObject({ name: 'NOT_PDF' });
  });

  it('uses the real pdf-parse library on a generated PDF outside the Jest VM', () => {
    const serverRoot = path.join(__dirname, '..');
    const script = `
      const { parseResumePdf } = require(${JSON.stringify(path.join(serverRoot, 'src/utils/resumeParser.js'))});
      const { buildTextPdf } = require(${JSON.stringify(path.join(serverRoot, 'tests/helpers/pdf.js'))});
      parseResumePdf(buildTextPdf('JavaScript and React'))
        .then((result) => {
          if (!/JavaScript/.test(result.text) || !/React/.test(result.text)) process.exit(2);
          if (!(result.pages >= 1)) process.exit(3);
          process.stdout.write('ok');
        })
        .catch((err) => {
          console.error(err && err.name, err && err.message);
          process.exit(1);
        });
    `;
    const output = execFileSync(process.execPath, ['-e', script], {
      cwd: serverRoot,
      encoding: 'utf8',
      timeout: 20000,
    });
    expect(output).toContain('ok');
  });

  it('uses the real library to reject an empty-page PDF as NO_TEXT', () => {
    const serverRoot = path.join(__dirname, '..');
    const script = `
      const { parseResumePdf } = require(${JSON.stringify(path.join(serverRoot, 'src/utils/resumeParser.js'))});
      const { buildEmptyPagePdf } = require(${JSON.stringify(path.join(serverRoot, 'tests/helpers/pdf.js'))});
      parseResumePdf(buildEmptyPagePdf())
        .then(() => process.exit(2))
        .catch((err) => {
          if (err && err.name === 'NO_TEXT') {
            process.stdout.write('ok');
            return;
          }
          console.error(err && err.name, err && err.message);
          process.exit(1);
        });
    `;
    const output = execFileSync(process.execPath, ['-e', script], {
      cwd: serverRoot,
      encoding: 'utf8',
      timeout: 20000,
    });
    expect(output).toContain('ok');
  });
});
