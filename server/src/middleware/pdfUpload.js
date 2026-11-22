const multer = require('multer');
const { badRequest } = require('../utils/AppError');

const MAX_PDF_BYTES = 2 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
});

const invalidFile = (message) => badRequest(message, [{ path: 'file', message }]);

const singlePdfFile = upload.single('file');

// Same pattern as csvUpload (D54 / D62): a cut-off multipart body must not become a 500.
function readUpload(req, res, next) {
  singlePdfFile(req, res, (err) => {
    if (!err || err instanceof multer.MulterError) return next(err);
    return next(invalidFile('The upload could not be read'));
  });
}

const pdfUpload = [readUpload];

module.exports = { pdfUpload, MAX_PDF_BYTES };
