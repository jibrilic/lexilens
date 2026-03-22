const video = document.getElementById('webcam');
const canvas = document.getElementById('overlayCanvas');
const ctx = canvas.getContext('2d');
const statusText = document.getElementById('status');
const freezeBtn = document.getElementById('freezeBtn');

const captureCanvas = document.createElement('canvas');
const captureCtx = captureCanvas.getContext('2d');

let worker;
let isProcessing = false;
let isFrozen = false; 
let currentLines = [];

// --- HEURISTIC ALGORITHM ---
function cleanOCRText(rawText) {
    let cleaned = rawText
        .replace(/\|/g, 'I')
        .replace(/0(?=[a-zA-Z])/g, 'O')
        .replace(/(?<=[a-zA-Z])0/g, 'O')
        .replace(/1(?=[a-zA-Z])/g, 'l');

    let words = cleaned.split(/\s+/);
    let validWords = [];

    for (let word of words) {
        let lettersOnly = word.replace(/[^a-zA-Z]/g, '');
        if (lettersOnly.length === 0) continue; 
        if (lettersOnly.length === 1 && !/^[aAiIoO]$/.test(lettersOnly)) continue; 
        if (lettersOnly.length > 1 && !/[aeiouyAEIOUY]/.test(lettersOnly)) continue; 

        validWords.push(word);
    }

    return validWords.join(' ').trim();
}

// --- INITIALIZATION (Now with Font Loading Guarantees!) ---
async function initOCR() {
    statusText.innerText = "Loading Dyslexia-friendly fonts...";

    // NEW: Force the JavaScript to wait until the font is fully downloaded and ready!
    try {
        await document.fonts.load('16px "OpenDyslexic"');
        await document.fonts.ready;
    } catch (err) {
        console.warn("Font loading error, but continuing anyway:", err);
    }

    statusText.innerText = "Loading AI engine...";
    worker = await Tesseract.createWorker('eng');
    
    // AI TUNING: THE WHITELIST
    await worker.setParameters({
        tessedit_char_whitelist: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?-\' '
    });

    statusText.innerText = "Engine loaded. Starting camera...";
    startCamera();
}

async function startCamera() {
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ 
            video: { facingMode: "environment" } 
        });
        video.srcObject = stream;

        video.addEventListener('playing', () => {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            captureCanvas.width = video.videoWidth;
            captureCanvas.height = video.videoHeight;
            
            statusText.innerText = "Aim at text to translate it live!";
            
            freezeBtn.disabled = false;
            freezeBtn.innerText = "Freeze Frame";
            
            processFrame(); 
        });
    } catch (err) {
        statusText.innerText = "Error accessing camera: " + err.message;
    }
}

freezeBtn.addEventListener('click', () => {
    if (isFrozen) {
        isFrozen = false;
        video.play();
        freezeBtn.innerText = "Freeze Frame";
        processFrame(); 
    } else {
        isFrozen = true;
        video.pause(); 
        freezeBtn.innerText = "Resume Live Video";
    }
});

async function processFrame() {
    if (isFrozen) return; 
    if (isProcessing) return;
    isProcessing = true;

    try {
        captureCtx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height);
        const result = await worker.recognize(captureCanvas);
        
        if (!isFrozen) {
            currentLines = result.data.lines; 
            drawOverlay(); 
        }
    } catch (err) {
        console.error("OCR Error:", err);
    }

    isProcessing = false;
    
    if (!isFrozen) {
        setTimeout(() => requestAnimationFrame(processFrame), 100);
    }
}

function drawOverlay() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const scaleX = canvas.clientWidth / video.videoWidth;
    const scaleY = canvas.clientHeight / video.videoHeight;

    currentLines.forEach(line => {
        const cleanText = cleanOCRText(line.text);

        // Confidence threshold set to 65 to prevent jitter
        if (line.confidence > 65 && cleanText !== "") { 
            const x = line.bbox.x0 * scaleX;
            const y = line.bbox.y0 * scaleY;
            const width = (line.bbox.x1 - line.bbox.x0) * scaleX;
            const height = (line.bbox.y1 - line.bbox.y0) * scaleY;

            ctx.fillStyle = 'rgba(253, 246, 227, 0.95)'; 
            
            ctx.beginPath();
            ctx.roundRect(x, y, width, height, 6); 
            ctx.fill();
            
            ctx.strokeStyle = 'rgba(200, 190, 170, 0.8)';
            ctx.lineWidth = 1;
            ctx.stroke();

            const fontSize = Math.floor(height * 0.75);
            ctx.font = `${fontSize}px 'OpenDyslexic', sans-serif`;
            ctx.fillStyle = '#222222'; 
            ctx.textBaseline = 'top';
            ctx.letterSpacing = "2px"; 

            ctx.fillText(cleanText, x + 4, y + 4, width - 8); 
            ctx.letterSpacing = "0px";
        }
    });
}

canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const clickY = event.clientY - rect.top;

    const scaleX = canvas.clientWidth / video.videoWidth;
    const scaleY = canvas.clientHeight / video.videoHeight;

    currentLines.forEach(line => {
        const cleanText = cleanOCRText(line.text);
        if (cleanText === "") return;

        const lX = line.bbox.x0 * scaleX;
        const lY = line.bbox.y0 * scaleY;
        const lWidth = (line.bbox.x1 - line.bbox.x0) * scaleX;
        const lHeight = (line.bbox.y1 - line.bbox.y0) * scaleY;

        if (clickX >= lX && clickX <= lX + lWidth &&
            clickY >= lY && clickY <= lY + lHeight) {
            
            alert(`LexiLens Read: ${cleanText}`);
        }
    });
});

initOCR();