const multer = require("multer");
const path = require("path");

// ------ Configure where and how uploaded files are saved ------
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "uploads/"); // ------ Save inside the uploads/ folder ------
  },
  filename: (req, file, cb) => {
    // ------ Create unique filename: timestamp + original extension (e.g., 1733591234567.jpg) ------
    const uniqueName = Date.now() + path.extname(file.originalname);
    cb(null, uniqueName);
  },
});

// ------ Allow only images and videos ------
const fileFilter = (req, file, cb) => {
  const allowedTypes = /jpeg|jpg|png|gif|mp4|mov|avi/;
  const extValid = allowedTypes.test(
    path.extname(file.originalname).toLowerCase(),
  );
  const mimeValid = allowedTypes.test(file.mimetype);

  if (extValid && mimeValid) {
    cb(null, true);
  } else {
    cb(
      new Error(
        "Only image (JPEG, PNG, GIF) and video (MP4, MOV) files are allowed!",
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
