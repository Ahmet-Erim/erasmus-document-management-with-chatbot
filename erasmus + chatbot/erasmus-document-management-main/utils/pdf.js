const { PDFDocument } = require('pdf-lib');
const fs = require('fs');

// PDF ve Resim (JPG/PNG) dosyalarını tek bir PDF'te birleştirir
async function mergeToPdf(files) {
  const mergedPdf = await PDFDocument.create();
  
  for (const file of files) {
    const fileBytes = fs.readFileSync(file.path);
    const ext = file.path.split('.').pop().toLowerCase();

    if (ext === 'pdf') {
      try {
        const pdfToMerge = await PDFDocument.load(fileBytes);
        const copiedPages = await mergedPdf.copyPages(pdfToMerge, pdfToMerge.getPageIndices());
        copiedPages.forEach((page) => {
          mergedPdf.addPage(page);
        });
      } catch (err) {
        console.error(`PDF yüklenirken hata oluştu (${file.docName}):`, err.message);
      }
    } else if (['jpg', 'jpeg', 'png'].includes(ext)) {
      try {
        let image;
        if (ext === 'png') {
          image = await mergedPdf.embedPng(fileBytes);
        } else {
          image = await mergedPdf.embedJpg(fileBytes);
        }

        const page = mergedPdf.addPage(); // Yeni bir A4 veya varsayılan sayfa ekle
        const { width, height } = page.getSize();
        
        const imageDims = image.scaleToFit(width - 40, height - 40); // 20px marjin

        page.drawImage(image, {
          x: page.getWidth() / 2 - imageDims.width / 2,
          y: page.getHeight() / 2 - imageDims.height / 2,
          width: imageDims.width,
          height: imageDims.height,
        });
      } catch (err) {
        console.error(`Resim PDF'e eklenirken hata oluştu (${file.docName}):`, err.message);
      }
    }
  }

  const pdfBytes = await mergedPdf.save();
  return pdfBytes;
}

module.exports = {
  mergeToPdf,
};
