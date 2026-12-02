const PAGE_SIZES = {
  A4: { width: 794, height: 1123 },
  Letter: { width: 816, height: 1056 },
};

const imageCache = new Map();

function loadImage(src) {
  if (imageCache.has(src)) return imageCache.get(src);
  const promise = new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
  imageCache.set(src, promise);
  return promise;
}

const INK_COLORS = { blue: '#4474c8', black: '#22252c', red: '#bf5360' };

function tintImage(image, color) {
  if (color === 'black') return image;
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const tint = INK_COLORS[color] || color;
  const red = parseInt(tint.slice(1, 3), 16);
  const green = parseInt(tint.slice(3, 5), 16);
  const blue = parseInt(tint.slice(5, 7), 16);
  for (let index = 0; index < pixels.data.length; index += 4) {
    const brightness = (pixels.data[index] + pixels.data[index + 1] + pixels.data[index + 2]) / 3;
    const ink = Math.max(0, Math.min(1, (245 - brightness) / 245));
    pixels.data[index] = red * ink + pixels.data[index] * (1 - ink);
    pixels.data[index + 1] = green * ink + pixels.data[index + 1] * (1 - ink);
    pixels.data[index + 2] = blue * ink + pixels.data[index + 2] * (1 - ink);
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}

function seededRandom(seed) {
  let value = seed || 1;
  return () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

export function missingCharacters(text, samplesByChar) {
  return [...new Set([...text].filter((character) => /[A-Za-z0-9]/.test(character) && !(samplesByChar[character] || []).some(Boolean)))];
}

export async function renderDocument(text, samplesByChar, settings, seed = 42) {
  const base = PAGE_SIZES[settings.paperSize] || PAGE_SIZES.A4;
  const landscape = settings.orientation === 'landscape';
  const pageSize = landscape ? { width: base.height, height: base.width } : base;
  const margin = Math.round(settings.margin * 2.2);
  const pageWidth = pageSize.width;
  const pageHeight = pageSize.height;
  const contentWidth = pageWidth - margin * 2;
  const contentHeight = pageHeight - margin * 2;
  const random = seededRandom(Number(seed) || 1);
  const pages = [];
  let canvas;
  let context;
  let x;
  let y;
  let lineHeight;
  let pageNumber = 0;
  const chosen = {};

  const createPage = () => {
    canvas = document.createElement('canvas');
    canvas.width = pageWidth * 2;
    canvas.height = pageHeight * 2;
    context = canvas.getContext('2d');
    context.scale(2, 2);
    context.fillStyle = settings.paperBackground === 'plain' ? '#fffdf9' : '#fffefb';
    context.fillRect(0, 0, pageWidth, pageHeight);
    if (settings.paperBackground !== 'plain') {
      context.strokeStyle = settings.paperBackground === 'ruled' ? '#d9e3ef' : '#dfe5ec';
      context.lineWidth = 0.7;
      const gap = settings.paperBackground === 'ruled' ? 29 : 24;
      for (let gridY = margin; gridY < pageHeight - margin; gridY += gap) {
        context.beginPath();
        context.moveTo(margin, gridY);
        context.lineTo(pageWidth - margin, gridY);
        context.stroke();
      }
      if (settings.paperBackground === 'grid') {
        for (let gridX = margin; gridX < pageWidth - margin; gridX += gap) {
          context.beginPath();
          context.moveTo(gridX, margin);
          context.lineTo(gridX, pageHeight - margin);
          context.stroke();
        }
      }
    }
    x = margin;
    y = margin + settings.handwritingSize;
    lineHeight = settings.handwritingSize * settings.lineSpacing;
    pageNumber += 1;
  };

  const newLine = (paragraph = false) => {
    x = margin;
    y += lineHeight + (paragraph ? settings.paragraphSpacing * 1.4 : 0);
    if (y + settings.handwritingSize > pageHeight - margin) {
      pages.push(canvas.toDataURL('image/png'));
      createPage();
    }
  };

  createPage();
  const lines = text.replace(/\r/g, '').split('\n');
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (!line) {
      newLine(true);
      continue;
    }
    const words = line.split(' ');
    for (let wordIndex = 0; wordIndex < words.length; wordIndex += 1) {
      const word = words[wordIndex];
      let wordWidth = 0;
      for (const character of word) {
        const options = samplesByChar[character] || [];
        if (!options.some(Boolean)) {
          wordWidth += settings.handwritingSize * 0.55 + settings.characterSpacing;
          continue;
        }
        const valid = options.filter(Boolean);
        const previous = chosen[character];
        let index = Math.floor(random() * valid.length);
        if (valid.length > 1 && valid[index] === previous) index = (index + 1 + Math.floor(random() * (valid.length - 1))) % valid.length;
        chosen[character] = valid[index];
        const image = tintImage(await loadImage(valid[index].dataUrl), settings.inkColor === 'custom' ? settings.customColor : settings.inkColor);
        const ratio = image.naturalWidth / image.naturalHeight || 0.65;
        wordWidth += settings.handwritingSize * Math.min(ratio, 1.4) + settings.characterSpacing;
      }
      const spaceWidth = settings.handwritingSize * 0.36 + settings.wordSpacing;
      if (x + wordWidth > margin + contentWidth && x > margin) newLine();
      for (const character of word) {
        const options = samplesByChar[character] || [];
        if (!options.some(Boolean)) {
          x += settings.handwritingSize * 0.55 + settings.characterSpacing;
          continue;
        }
        const valid = options.filter(Boolean);
        const selected = chosen[character] || valid[0];
        const image = tintImage(await loadImage(selected.dataUrl), settings.inkColor === 'custom' ? settings.customColor : settings.inkColor);
        const ratio = image.naturalWidth / image.naturalHeight || 0.65;
        const height = settings.handwritingSize;
        const width = Math.max(5, height * Math.min(ratio, 1.4));
        const baseline = (random() - 0.5) * settings.randomness * 1.8;
        const rotation = (random() - 0.5) * settings.rotation;
        if (x + width > margin + contentWidth) newLine();
        context.save();
        context.translate(x + width / 2, y - height / 2 + baseline);
        context.rotate((rotation * Math.PI) / 180);
        context.globalAlpha = 0.96;
        context.globalCompositeOperation = 'source-over';
        context.drawImage(image, -width / 2, -height / 2, width, height);
        context.restore();
        x += width + settings.characterSpacing + (random() - 0.5) * settings.randomness;
      }
      if (wordIndex < words.length - 1) x += spaceWidth;
    }
    if (lineIndex < lines.length - 1) newLine();
  }
  pages.push(canvas.toDataURL('image/png'));
  return { pages, pageWidth, pageHeight, pageNumber };
}

export { PAGE_SIZES };
