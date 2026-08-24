const nodemailer = require('nodemailer');
const config = require('../config');

// E-posta göndericisi oluştur
const transporter = nodemailer.createTransport({
  host: config.SMTP_HOST,
  port: config.SMTP_PORT,
  secure: config.SMTP_PORT === 465, // 465 için true, 587 için false
  auth: {
    user: config.SMTP_USER,
    pass: config.SMTP_PASS,
  },
});

/**
 * E-posta gönderme fonksiyonu.
 * @param {string|string[]} to - Alıcı(lar) e-posta adresi (virgülle ayrılmış string de olabilir).
 * @param {string} subject - E-posta başlığı.
 * @param {string} html - E-posta içeriği (HTML).
 * @param {Array} attachments - Nodemailer ekleri dizisi (isteğe bağlı).
 */
async function sendEmail(to, subject, html, attachments = []) {
  try {
    // E-posta ayarları tam değilse sadece log'a yazıp geç (geliştirme ortamı için faydalı olabilir)
    if (!config.SMTP_USER || !config.SMTP_PASS) {
      console.warn('SMTP yapılandırması eksik. E-posta gönderilemedi. Detaylar:');
      console.warn(`Alıcı: ${to}\nBaşlık: ${subject}`);
      return false;
    }

    const info = await transporter.sendMail({
      from: config.SMTP_FROM,
      to: config.SMTP_FROM, // Gönderici mailini "to" kısmına koyuyoruz, böylece alıcı "kime" kısmında göndereni görür.
      bcc: Array.isArray(to) ? to.join(', ') : to, // Alıcılar gizli karbon kopya (bcc) olarak ekleniyor.
      subject: subject,
      html: html,
      attachments: attachments,
    });

    console.log(`E-posta başarıyla gönderildi: ${info.messageId}`);
    return true;
  } catch (error) {
    console.error('E-posta gönderme hatası:', error);
    return false;
  }
}

module.exports = {
  sendEmail,
};
