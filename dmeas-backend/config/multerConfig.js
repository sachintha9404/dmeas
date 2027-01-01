const fs = require("fs");
const multer = require("multer");
const path = require("path");

const uploadDir = path.join(__dirname, "..", "uploads");
fs.mkdirSync(uploadDir, { recursive: true });

// ------ Configure where and how uploaded files are saved ------
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const uniqueName = Date.now() + path.extname(file.originalname);
    cb(null, uniqueName);
  },
});

// ------ Allow only images and videos ------
const fileFilter = (_req, file, cb) => {
  const allowedExt = /\.(jpeg|jpg|png|gif|webp|mp4|mov|avi|webm)$/i;
  const allowedMime =
    /^(image\/(jpeg|jpg|png|gif|webp)|video\/(mp4|quicktime|x-msvideo|msvideo|webm))$/i;

  const extValid = allowedExt.test(path.extname(file.originalname));
  const mimeValid = allowedMime.test(file.mimetype);

  if (extValid && mimeValid) {
    cb(null, true);
  } else {
    cb(
      new Error(
        "Only image (JPEG, PNG, GIF, WebP) and video (MP4, MOV, AVI, WebM) files are allowed!",
      ),
      false,
    );
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 15 * 1024 * 1024 }, // Max 15 MB
  fileFilter,
});

module.exports = upload;
