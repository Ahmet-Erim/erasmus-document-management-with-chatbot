// Otomatik hatırlatma e-postaları — her gün 00:30'da çalışır.
// Son 7, 3 ve 1 gün kala eksik belgesi olan katılımcılara bildirim gönderir.
const cron = require('node-cron');
const db = require('../db/database');
const { sendEmail } = require('./email');

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

// Verilen tarihten kaç gün kaldığını hesapla (negatif = geçmiş)
function daysUntil(dateStr) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  return Math.round((target - today) / (1000 * 60 * 60 * 24));
}

// Belirli bir kategoride (oncesi/normal) eksik belgesi olan kullanıcıları bul
// Eksik = yüklenmemiş veya reddedilmiş belge
function findUsersWithMissingDocs(mobilityId, kategori) {
  const docs = db
    .prepare("SELECT id FROM mobility_documents WHERE mobility_id = ? AND kategori = ?")
    .all(mobilityId, kategori);

  if (docs.length === 0) return [];

  const users = db
    .prepare(
      `SELECT u.id, u.email, u.full_name
       FROM users u
       JOIN mobility_users mu ON mu.user_id = u.id
       WHERE mu.mobility_id = ? AND u.role = 'user'`
    )
    .all(mobilityId);

  const result = [];

  for (const user of users) {
    const missingDocs = [];
    for (const doc of docs) {
      const sub = db
        .prepare(
          "SELECT status FROM submissions WHERE mobility_id = ? AND user_id = ? AND document_id = ?"
        )
        .get(mobilityId, user.id, doc.id);

      // Yüklenmemiş veya reddedilmiş = eksik
      if (!sub || sub.status === 'reddedildi') {
        const docInfo = db.prepare('SELECT ad FROM mobility_documents WHERE id = ?').get(doc.id);
        missingDocs.push(docInfo ? docInfo.ad : 'Belirtilmemiş');
      }
    }

    if (missingDocs.length > 0) {
      result.push({ user, missingDocs });
    }
  }

  return result;
}

// Hatırlatma maili gönder
async function sendReminderEmail(user, mobility, kategoriAdi, bitisDate, remainingDays, missingDocs) {
  const subject = `⏰ Hatırlatma: ${remainingDays} gün kaldı — ${mobility.donem} ${mobility.tur}`;

  const docListHtml = missingDocs
    .map(d => `<li style="margin-bottom:4px">📄 ${d}</li>`)
    .join('');

  const urgencyColor = remainingDays === 1 ? '#c0392b' : remainingDays === 3 ? '#e67e22' : '#2980b9';

  const html = `
    <div style="font-family: sans-serif; line-height: 1.7; color: #333; max-width: 600px;">
      <h2 style="color: ${urgencyColor};">⏰ Belge Yükleme Hatırlatması</h2>
      <p>Sayın ${user.full_name || user.email},</p>
      <p>
        <strong>${mobility.donem} ${mobility.tur}</strong> hareketliliği kapsamındaki
        <strong>"${kategoriAdi}"</strong> belgelerini yükleme süreniz
        <strong style="color:${urgencyColor}">${remainingDays} gün</strong> sonra
        (<strong>${bitisDate}</strong>) sona erecek.
      </p>
      <div style="background:#fff8f0;border-left:4px solid ${urgencyColor};padding:12px 16px;margin:15px 0;border-radius:4px">
        <strong>Eksik / Reddedilmiş Belgeleriniz:</strong>
        <ul style="margin:8px 0 0; padding-left:20px">
          ${docListHtml}
        </ul>
      </div>
      <p>Lütfen sisteme giriş yaparak belgelerinizi en kısa sürede yükleyiniz.</p>
      <hr style="border:none;border-top:1px solid #eee;margin:20px 0">
      <small style="color:#888">Bu otomatik bir bildirimdir. KOSTU Erasmus Belge Yönetim Sistemi</small>
    </div>`;

  return sendEmail([user.email], subject, html);
}

// Ana kontrol fonksiyonu — cron veya manuel test için dışa aktarılır
async function runReminderCheck() {
  const today = todayISO();
  const REMIND_DAYS = [7, 3, 1];

  console.log(`[Hatırlatıcı] Kontrol başlatıldı: ${today}`);

  // Aktif hareketlilikleri al (hareketlilik bitiş tarihi henüz geçmemiş)
  const mobilities = db
    .prepare("SELECT * FROM mobilities WHERE bitis_tarih >= ?")
    .all(today);

  let totalSent = 0;

  for (const mob of mobilities) {
    // --- Gitmeden Önce belgeleri ---
    const daysOncesi = daysUntil(mob.yukleme_bitis);
    if (REMIND_DAYS.includes(daysOncesi)) {
      const affected = findUsersWithMissingDocs(mob.id, 'oncesi');
      for (const { user, missingDocs } of affected) {
        try {
          await sendReminderEmail(user, mob, 'Gitmeden Önce', mob.yukleme_bitis, daysOncesi, missingDocs);
          totalSent++;
          console.log(`[Hatırlatıcı] Gönderildi (oncesi, ${daysOncesi}g): ${user.email} — Hareketlilik ${mob.id}`);
        } catch (e) {
          console.error(`[Hatırlatıcı] Hata (oncesi): ${user.email}`, e.message);
        }
      }
    }

    // --- Döndükten Sonra belgeleri ---
    const normalBitis = mob.yukleme_bitis_normal || mob.yukleme_bitis; // fallback
    const daysNormal = daysUntil(normalBitis);
    if (REMIND_DAYS.includes(daysNormal)) {
      const affected = findUsersWithMissingDocs(mob.id, 'normal');
      for (const { user, missingDocs } of affected) {
        try {
          await sendReminderEmail(user, mob, 'Döndükten Sonra', normalBitis, daysNormal, missingDocs);
          totalSent++;
          console.log(`[Hatırlatıcı] Gönderildi (normal, ${daysNormal}g): ${user.email} — Hareketlilik ${mob.id}`);
        } catch (e) {
          console.error(`[Hatırlatıcı] Hata (normal): ${user.email}`, e.message);
        }
      }
    }
  }

  console.log(`[Hatırlatıcı] Tamamlandı. Toplam ${totalSent} mail gönderildi.`);
}

// Cron job'ı başlat: Her gün 00:30'da çalışır
function startReminderCron() {
  cron.schedule('30 0 * * *', () => {
    runReminderCheck().catch(err =>
      console.error('[Hatırlatıcı] Beklenmeyen hata:', err)
    );
  }, {
    timezone: 'Europe/Istanbul',
  });

  console.log('[Hatırlatıcı] Cron job başlatıldı — Her gün 00:30\'da (İstanbul) çalışacak.');
}

module.exports = { startReminderCron, runReminderCheck };
