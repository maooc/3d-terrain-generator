import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

class SimplexNoise {
    constructor(seed = Math.random()) {
        this.p = new Uint8Array(256);
        this.perm = new Uint8Array(512);
        this.permMod12 = new Uint8Array(512);
        
        for (let i = 0; i < 256; i++) {
            this.p[i] = i;
        }
        
        let n, q;
        for (let i = 255; i > 0; i--) {
            seed = (seed * 16807) % 2147483647;
            n = seed % (i + 1);
            q = this.p[i];
            this.p[i] = this.p[n];
            this.p[n] = q;
        }
        
        for (let i = 0; i < 512; i++) {
            this.perm[i] = this.p[i & 255];
            this.permMod12[i] = this.perm[i] % 12;
        }
        
        this.grad3 = new Float32Array([
            1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
            1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
            0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1
        ]);
    }
    
    noise2D(x, y) {
        const F2 = 0.5 * (Math.sqrt(3) - 1);
        const G2 = (3 - Math.sqrt(3)) / 6;
        
        let n0, n1, n2;
        const s = (x + y) * F2;
        const i = Math.floor(x + s);
        const j = Math.floor(y + s);
        const t = (i + j) * G2;
        const X0 = i - t;
        const Y0 = j - t;
        const x0 = x - X0;
        const y0 = y - Y0;
        
        let i1, j1;
        if (x0 > y0) {
            i1 = 1;
            j1 = 0;
        } else {
            i1 = 0;
            j1 = 1;
        }
        
        const x1 = x0 - i1 + G2;
        const y1 = y0 - j1 + G2;
        const x2 = x0 - 1 + 2 * G2;
        const y2 = y0 - 1 + 2 * G2;
        
        const ii = i & 255;
        const jj = j & 255;
        
        let t0 = 0.5 - x0 * x0 - y0 * y0;
        if (t0 < 0) {
            n0 = 0;
        } else {
            t0 *= t0;
            const gi0 = this.permMod12[ii + this.perm[jj]] * 3;
            n0 = t0 * t0 * (this.grad3[gi0] * x0 + this.grad3[gi0 + 1] * y0);
        }
        
        let t1 = 0.5 - x1 * x1 - y1 * y1;
        if (t1 < 0) {
            n1 = 0;
        } else {
            t1 *= t1;
            const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1]] * 3;
            n1 = t1 * t1 * (this.grad3[gi1] * x1 + this.grad3[gi1 + 1] * y1);
        }
        
        let t2 = 0.5 - x2 * x2 - y2 * y2;
        if (t2 < 0) {
            n2 = 0;
        } else {
            t2 *= t2;
            const gi2 = this.permMod12[ii + 1 + this.perm[jj + 1]] * 3;
            n2 = t2 * t2 * (this.grad3[gi2] * x2 + this.grad3[gi2 + 1] * y2);
        }
        
        return 70 * (n0 + n1 + n2);
    }
}

class TerrainGenerator {
    constructor() {
        this.container = document.getElementById('container');
        this.simplex = new SimplexNoise();
        this.terrainType = 'mountains';
        this.heightScale = 20;
        this.detailLevel = 4;
        this.waterLevel = 0;
        this.colorMode = 'natural';
        this.flyMode = false;
        this.clock = new THREE.Clock();
        this.frameCount = 0;
        this.lastTime = performance.now();
        this.moveSpeed = 0.5;
        this.keys = {};
        
        this.init();
        this.createTerrain();
        this.createWater();
        this.createSkybox();
        this.setupEventListeners();
        this.animate();
    }
    
    init() {
        this.scene = new THREE.Scene();
        
        this.camera = new THREE.PerspectiveCamera(
            60,
            window.innerWidth / window.innerHeight,
            0.1,
            2000
        );
        this.camera.position.set(0, 50, 100);
        
        this.renderer = new THREE.WebGLRenderer({ antialias: true });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.container.appendChild(this.renderer.domElement);
        
        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.1;
        this.controls.minDistance = 10;
        this.controls.maxDistance = 500;
        
        const ambientLight = new THREE.AmbientLight(0x404040, 0.5);
        this.scene.add(ambientLight);
        
        this.sunLight = new THREE.DirectionalLight(0xffffff, 1);
        this.sunLight.position.set(100, 100, 50);
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.width = 2048;
        this.sunLight.shadow.mapSize.height = 2048;
        this.sunLight.shadow.camera.near = 0.5;
        this.sunLight.shadow.camera.far = 500;
        this.sunLight.shadow.camera.left = -200;
        this.sunLight.shadow.camera.right = 200;
        this.sunLight.shadow.camera.top = 200;
        this.sunLight.shadow.camera.bottom = -200;
        this.scene.add(this.sunLight);
        
        window.addEventListener('resize', () => this.onWindowResize());
    }
    
    createTerrain() {
        if (this.terrain) {
            this.scene.remove(this.terrain);
            this.terrain.geometry.dispose();
            this.terrain.material.dispose();
        }
        
        const size = 256;
        const segments = 255;
        const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
        
        const positions = geometry.attributes.position.array;
        const colors = new Float32Array(positions.length);
        
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 1];
            
            let height = this.getHeight(x, z);
            positions[i + 2] = height;
            
            const color = this.getTerrainColor(x, z, height);
            colors[i] = color.r;
            colors[i + 1] = color.g;
            colors[i + 2] = color.b;
        }
        
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.computeVertexNormals();
        
        const material = new THREE.MeshPhongMaterial({
            vertexColors: true,
            flatShading: true,
            shininess: 10
        });
        
        this.terrain = new THREE.Mesh(geometry, material);
        this.terrain.rotation.x = -Math.PI / 2;
        this.terrain.receiveShadow = true;
        this.terrain.castShadow = true;
        this.scene.add(this.terrain);
    }
    
    getHeight(x, z) {
        let height = 0;
        let amplitude = 1;
        let frequency = 0.02;
        
        const typeParams = {
            mountains: { amplitude: 1.5, frequency: 0.015 },
            hills: { amplitude: 0.5, frequency: 0.025 },
            canyon: { amplitude: 1, frequency: 0.02 },
            islands: { amplitude: 0.8, frequency: 0.018 }
        };
        
        const params = typeParams[this.terrainType];
        
        for (let i = 0; i < this.detailLevel; i++) {
            height += this.simplex.noise2D(x * frequency, z * frequency) * amplitude;
            amplitude *= 0.5;
            frequency *= 2;
        }
        
        if (this.terrainType === 'canyon') {
            const ridge = Math.abs(this.simplex.noise2D(x * 0.01, z * 0.01));
            height = height * 0.5 + ridge * 20;
        } else if (this.terrainType === 'islands') {
            const dist = Math.sqrt(x * x + z * z) * 0.01;
            height = height - dist * 5;
        }
        
        return height * this.heightScale * params.amplitude;
    }
    
    getTerrainColor(x, z, height) {
        const color = new THREE.Color();
        
        if (this.colorMode === 'natural') {
            if (height < this.waterLevel - 2) {
                color.setHex(0x1a5276);
            } else if (height < this.waterLevel + 2) {
                color.setHex(0xf4d03f);
            } else if (height < this.heightScale * 0.3) {
                color.setHex(0x27ae60);
            } else if (height < this.heightScale * 0.6) {
                color.setHex(0x7d6608);
            } else if (height < this.heightScale * 0.8) {
                color.setHex(0x6e4b3a);
            } else {
                color.setHex(0xffffff);
            }
        } else if (this.colorMode === 'height') {
            const t = (height + this.heightScale) / (this.heightScale * 2);
            color.setHSL(0.7 - t * 0.7, 1, 0.5);
        } else if (this.colorMode === 'temperature') {
            const temp = this.simplex.noise2D(x * 0.01, z * 0.01) * 0.5 + 0.5;
            color.setHSL(0.7 - temp * 0.7, 1, 0.5);
        } else if (this.colorMode === 'moisture') {
            const moisture = this.simplex.noise2D(x * 0.015 + 100, z * 0.015 + 100) * 0.5 + 0.5;
            color.setHSL(0.5 - moisture * 0.3, 1, 0.5);
        }
        
        return color;
    }
    
    createWater() {
        if (this.water) {
            this.scene.remove(this.water);
            this.water.geometry.dispose();
            this.water.material.dispose();
        }
        
        const geometry = new THREE.PlaneGeometry(300, 300);
        const material = new THREE.MeshPhongMaterial({
            color: 0x0077be,
            transparent: true,
            opacity: 0.7,
            shininess: 100
        });
        
        this.water = new THREE.Mesh(geometry, material);
        this.water.rotation.x = -Math.PI / 2;
        this.water.position.y = this.waterLevel;
        this.scene.add(this.water);
    }
    
    createSkybox() {
        const skyGeo = new THREE.SphereGeometry(1000, 32, 32);
        const skyMat = new THREE.ShaderMaterial({
            uniforms: {
                topColor: { value: new THREE.Color(0x0077ff) },
                bottomColor: { value: new THREE.Color(0xffffff) },
                offset: { value: 33 },
                exponent: { value: 0.6 }
            },
            vertexShader: `
                varying vec3 vWorldPosition;
                void main() {
                    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
                    vWorldPosition = worldPosition.xyz;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 topColor;
                uniform vec3 bottomColor;
                uniform float offset;
                uniform float exponent;
                varying vec3 vWorldPosition;
                void main() {
                    float h = normalize(vWorldPosition + offset).y;
                    gl_FragColor = vec4(mix(bottomColor, topColor, max(pow(max(h, 0.0), exponent), 0.0)), 1.0);
                }
            `,
            side: THREE.BackSide
        });
        
        this.sky = new THREE.Mesh(skyGeo, skyMat);
        this.scene.add(this.sky);
    }
    
    setupEventListeners() {
        document.getElementById('terrainType').addEventListener('change', (e) => {
            this.terrainType = e.target.value;
            this.createTerrain();
        });
        
        document.getElementById('heightScale').addEventListener('input', (e) => {
            this.heightScale = parseFloat(e.target.value);
            this.createTerrain();
        });
        
        document.getElementById('detailLevel').addEventListener('input', (e) => {
            this.detailLevel = parseInt(e.target.value);
            this.createTerrain();
        });
        
        document.getElementById('waterLevel').addEventListener('input', (e) => {
            this.waterLevel = parseFloat(e.target.value);
            this.water.position.y = this.waterLevel;
            this.createTerrain();
        });
        
        document.getElementById('colorMode').addEventListener('change', (e) => {
            this.colorMode = e.target.value;
            this.createTerrain();
        });
        
        document.getElementById('regenerateBtn').addEventListener('click', () => {
            this.simplex = new SimplexNoise();
            this.createTerrain();
        });
        
        document.getElementById('flyModeBtn').addEventListener('click', (e) => {
            this.flyMode = !this.flyMode;
            e.target.classList.toggle('active');
            this.controls.enabled = !this.flyMode;
        });
        
        document.addEventListener('keydown', (e) => {
            this.keys[e.code] = true;
        });
        
        document.addEventListener('keyup', (e) => {
            this.keys[e.code] = false;
        });
    }
    
    updateFlyMode() {
        if (!this.flyMode) return;
        
        const direction = new THREE.Vector3();
        const right = new THREE.Vector3();
        
        this.camera.getWorldDirection(direction);
        right.crossVectors(direction, this.camera.up).normalize();
        
        if (this.keys['KeyW']) {
            this.camera.position.addScaledVector(direction, this.moveSpeed);
        }
        if (this.keys['KeyS']) {
            this.camera.position.addScaledVector(direction, -this.moveSpeed);
        }
        if (this.keys['KeyA']) {
            this.camera.position.addScaledVector(right, -this.moveSpeed);
        }
        if (this.keys['KeyD']) {
            this.camera.position.addScaledVector(right, this.moveSpeed);
        }
        if (this.keys['Space']) {
            this.camera.position.y += this.moveSpeed;
        }
        if (this.keys['ShiftLeft']) {
            this.camera.position.y -= this.moveSpeed;
        }
        
        const yaw = 0;
        const pitch = 0;
        
        if (this.keys['ArrowLeft']) {
            this.camera.rotation.y += 0.02;
        }
        if (this.keys['ArrowRight']) {
            this.camera.rotation.y -= 0.02;
        }
        if (this.keys['ArrowUp']) {
            this.camera.rotation.x -= 0.02;
        }
        if (this.keys['ArrowDown']) {
            this.camera.rotation.x += 0.02;
        }
    }
    
    updateInfo() {
        const pos = this.camera.position;
        document.getElementById('coords').textContent = `坐标: ${pos.x.toFixed(1)}, ${pos.z.toFixed(1)}`;
        document.getElementById('height').textContent = `高度: ${pos.y.toFixed(1)}`;
    }
    
    updateFPS() {
        this.frameCount++;
        const currentTime = performance.now();
        
        if (currentTime - this.lastTime >= 1000) {
            document.getElementById('fps').textContent = `FPS: ${this.frameCount}`;
            this.frameCount = 0;
            this.lastTime = currentTime;
        }
    }
    
    onWindowResize() {
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
    
    animate() {
        requestAnimationFrame(() => this.animate());
        
        const time = this.clock.getElapsedTime();
        
        this.water.position.y = this.waterLevel + Math.sin(time * 0.5) * 0.2;
        
        this.sunLight.position.x = Math.cos(time * 0.1) * 100;
        this.sunLight.position.z = Math.sin(time * 0.1) * 100;
        
        this.updateFlyMode();
        this.controls.update();
        this.updateInfo();
        this.updateFPS();
        
        this.renderer.render(this.scene, this.camera);
    }
}

new TerrainGenerator();
