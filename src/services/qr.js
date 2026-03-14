const QRCode = require('qrcode');

const qrService = {
  async generateQRDataUrl(data) {
    return QRCode.toDataURL(data, {
      width: 300,
      margin: 2,
      color: { dark: '#1a1a2e', light: '#ffffff' },
    });
  },

  async generateQRBuffer(data) {
    return QRCode.toBuffer(data, {
      width: 300,
      margin: 2,
    });
  },
};

module.exports = qrService;
