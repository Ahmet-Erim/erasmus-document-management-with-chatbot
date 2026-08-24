const db = require('./db/database');

console.log('Veritabanı sıfırlanıyor...');

try {
  // Yabancı anahtar denetimini geçici olarak kapatmak, toplu silme için daha güvenlidir
  db.exec('PRAGMA foreign_keys = OFF');
  
  const tx = db.transaction(() => {
    // Tüm hareketlilikler ve ona bağlı veriler
    db.exec('DELETE FROM mobilities');
    db.exec('DELETE FROM mobility_documents');
    db.exec('DELETE FROM mobility_users');
    db.exec('DELETE FROM submissions');
    
    // Duyurular ve adres defteri
    db.exec('DELETE FROM duyurular');
    db.exec('DELETE FROM ortak_duyurular');
    db.exec('DELETE FROM ortak_duyuru_kisiler');
    
    // Loglar
    db.exec('DELETE FROM audit_log');
    
    // Öğrenci kullanıcıları sil (admin ve coordinator hariç)
    db.exec("DELETE FROM users WHERE role = 'user'");
  });

  tx();
  
  db.exec('PRAGMA foreign_keys = ON');

  // Auto-increment sayaçlarını sıfırlayalım
  db.exec("DELETE FROM sqlite_sequence WHERE name IN ('mobilities', 'mobility_documents', 'mobility_users', 'submissions', 'duyurular', 'ortak_duyurular', 'ortak_duyuru_kisiler', 'audit_log')");

  console.log('Başarılı! Veritabanı admin ve koordinatör dışında sıfırlandı.');
} catch (error) {
  console.error('Hata:', error.message);
}
