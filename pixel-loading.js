class Particle {
    constructor(x, y, color) {
        this.originalX = x;
        this.originalY = y;
        this.x = Math.random() * canvas.width;
        this.y = Math.random() * canvas.height;
        this.color = color;
        this.speed = 0.025;
    }

    move() {
        const dx = this.originalX - this.x;
        const dy = this.originalY - this.y;
        if (Math.abs(dx) < 0.1 && Math.abs(dy) < 0.1) {
            this.x = this.originalX;
            this.y = this.originalY;
            return true;
        }
        this.x += dx * this.speed;
        this.y += dy * this.speed;
        return false;
    }
}

let canvas = document.getElementById('canvas');
let ctx = canvas.getContext('2d');

let particles = [];
const imageSources = [
    './assets/art/ButterBell.jpg',
    './assets/art/Cake.jpg',
    './assets/art/ChainSmoking.jpg',
    './assets/art/LightSwitch.jpg',
    './assets/art/smlThreeWay.png'
];
const sampleCanvas = document.createElement('canvas');
sampleCanvas.width = 300;
sampleCanvas.height = 300;
const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
let imageIndex = 0;
const frame = canvas.closest('.pixel-art-frame');
let settled = false;
let advancing = false;
let scrollOffset = 0;
let touchY = null;

canvas.width = sampleCanvas.width;
canvas.height = sampleCanvas.height;

function loadImage() {
    settled = false;
    advancing = false;

    const image = new Image();
    image.onload = function () {
        const scale = Math.min(sampleCanvas.width / image.width, sampleCanvas.height / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        sampleCtx.clearRect(0, 0, sampleCanvas.width, sampleCanvas.height);
        sampleCtx.drawImage(image, (sampleCanvas.width - width) / 2, (sampleCanvas.height - height) / 2, width, height);

        const imageData = sampleCtx.getImageData(0, 0, sampleCanvas.width, sampleCanvas.height);
        particles = [];

        for (let y = 0; y < sampleCanvas.height; y++) {
            for (let x = 0; x < sampleCanvas.width; x++) {
                const index = (y * sampleCanvas.width + x) * 4;
                const r = imageData.data[index];
                const g = imageData.data[index + 1];
                const b = imageData.data[index + 2];
                const a = imageData.data[index + 3];

                if (a > 128) {
                    particles.push(new Particle(x, y, `rgba(${r}, ${g}, ${b}, ${a})`));
                }
            }
        }

        animate();
    };
    image.onerror = function () {
        settled = true;
    };
    image.src = imageSources[imageIndex];
}

function drawParticles() {
    let allSettled = true;
    for (const particle of particles) {
        if (!particle.move()) allSettled = false;

        ctx.fillStyle = particle.color;
        ctx.fillRect(particle.x, particle.y, 1, 1);
    }
    return allSettled;
}

function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (drawParticles()) {
        settled = true;
        return;
    }
    requestAnimationFrame(animate);
}

function advanceImage() {
    if (!settled || advancing) return;
    advancing = true;
    canvas.classList.add('is-hidden');
    window.setTimeout(() => {
        imageIndex = (imageIndex + 1) % imageSources.length;
        particles = [];
        scrollOffset = 0;
        canvas.style.transform = 'translateY(0)';
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.classList.remove('is-hidden');
        loadImage();
    }, 350);
}

function scrollImage(distance) {
    if (!settled || advancing || distance <= 0) return;

    scrollOffset = Math.min(frame.clientHeight * 0.8, scrollOffset + distance);
    canvas.style.transform = `translateY(${-scrollOffset}px)`;
    if (scrollOffset >= frame.clientHeight * 0.8) advanceImage();
}

frame.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (event.deltaY < 0 && settled && !advancing) {
        scrollOffset = Math.max(0, scrollOffset + event.deltaY);
        canvas.style.transform = `translateY(${-scrollOffset}px)`;
        return;
    }
    scrollImage(event.deltaY);
}, { passive: false });

frame.addEventListener('touchstart', (event) => {
    touchY = event.touches[0].clientY;
}, { passive: true });

frame.addEventListener('touchmove', (event) => {
    event.preventDefault();
    const nextY = event.touches[0].clientY;
    if (touchY !== null) scrollImage(touchY - nextY);
    touchY = nextY;
}, { passive: false });

frame.addEventListener('touchend', () => {
    touchY = null;
});

loadImage();