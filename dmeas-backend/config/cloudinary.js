const cloudinary = require("cloudinary").v2;

const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || "").trim();
const apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
const apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();

const isCloudinaryConfigured = Boolean(cloudName && apiKey && apiSecret);

if (isCloudinaryConfigured) {
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
  });
}

function uploadFileToCloudinary(filePath) {
  return cloudinary.uploader.upload(filePath, {
    folder: "dmeas/evidence",
    resource_type: "auto",
  });
}

module.exports = { isCloudinaryConfigured, uploadFileToCloudinary };
