const path = require('path');
const multer = require('multer');
const { badRequest } = require('../utils/AppError');

const MAX_CSV_BYTES = 1024 * 1024;
// Browsers and Excel on Windows send CSV files under any of these types.
const CSV_MIME_TYPES = new Set(['text/csv', 'application/csv', 'application/vnd.ms-excel', 'text/plain']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CSV_BYTES, files: 1 },
});

const invalidFile = (message) => badRequest(message, [{ path: 'file', message }]);

const singleCsvFile = upload.single('file');

// D62: a cut-off or malformed multipart body reaches us as a plain Error, which must not become a 500.
function readUpload(req, res, next) {
  singleCsvFile(req, res, (err) => {
    if (!err || err instanceof multer.MulterError) return next(err);
    return next(invalidFile('The upload could not be read'));
  });
}

function checkCsvFile(req, res, next) {
  const { file } = req;
  if (!file) return next(invalidFile('Attach a CSV file in the field "file"'));

  const extension = path.extname(file.originalname || '').toLowerCase();
  const mimeType = String(file.mimetype || '').split(';')[0].trim().toLowerCase();
  if (extension !== '.csv' || !CSV_MIME_TYPES.has(mimeType)) {
    return next(invalidFile('Only .csv files are accepted'));
  }
  // NUL bytes mean a binary file (an image or a spreadsheet) renamed to .csv.
  if (file.buffer.includes(0)) return next(invalidFile('The file is not a text CSV file'));
  return next();
}

const csvUpload = [readUpload, checkCsvFile];

module.exports = { csvUpload, MAX_CSV_BYTES };
