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

class TerrainEditor {
    constructor(terrainGenerator) {
        this.tg = terrainGenerator;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.isEditing = false;
        this.brushType = 'raise';
        this.brushSize = 5;
        this.brushStrength = 1;
        this.isDrawing = false;
        
        this.createBrushIndicator();
        this.setupEventListeners();
    }
    
    createBrushIndicator() {
        const geometry = new THREE.RingGeometry(0.1, 1, 32);
        const material = new THREE.MeshBasicMaterial({
            color: 0xffff00,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.6
        });
        this.brushIndicator = new THREE.Mesh(geometry, material);
        this.brushIndicator.rotation.x = -Math.PI / 2;
        this.brushIndicator.visible = false;
        this.tg.scene.add(this.brushIndicator);
    }
    
    setupEventListeners() {
        const canvas = this.tg.renderer.domElement;
        
        canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
        canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
        canvas.addEventListener('mouseup', () => this.onMouseUp());
        canvas.addEventListener('mouseleave', () => this.onMouseUp());
        
        document.getElementById('brushType').addEventListener('change', (e) => {
            this.brushType = e.target.value;
        });
        
        document.getElementById('brushSize').addEventListener('input', (e) => {
            this.brushSize = parseFloat(e.target.value);
            this.updateBrushIndicator();
        });
        
        document.getElementById('brushStrength').addEventListener('input', (e) => {
            this.brushStrength = parseFloat(e.target.value);
        });
    }
    
    onMouseMove(e) {
        this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        
        if (this.isEditing) {
            this.updateBrushPosition();
            if (this.isDrawing) {
                this.applyBrush();
            }
        }
    }
    
    onMouseDown(e) {
        if (e.button === 0 && this.isEditing) {
            this.isDrawing = true;
            this.applyBrush();
        }
    }
    
    onMouseUp() {
        this.isDrawing = false;
    }
    
    updateBrushPosition() {
        this.raycaster.setFromCamera(this.mouse, this.tg.camera);
        const intersects = this.raycaster.intersectObject(this.tg.terrain);
        
        if (intersects.length > 0) {
            const point = intersects[0].point;
            this.brushIndicator.position.set(point.x, point.y + 0.5, point.z);
            this.brushIndicator.visible = true;
            this.updateBrushIndicator();
        } else {
            this.brushIndicator.visible = false;
        }
    }
    
    updateBrushIndicator() {
        this.brushIndicator.scale.set(this.brushSize, this.brushSize, 1);
    }
    
    applyBrush() {
        this.raycaster.setFromCamera(this.mouse, this.tg.camera);
        const intersects = this.raycaster.intersectObject(this.tg.terrain);
        
        if (intersects.length === 0) return;
        
        const point = intersects[0].point;
        const positions = this.tg.terrain.geometry.attributes.position.array;
        const segments = 255;
        const size = 256;
        
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 1];
            const dist = Math.sqrt((x - point.x) ** 2 + (z - point.z) ** 2);
            
            if (dist < this.brushSize) {
                const falloff = 1 - (dist / this.brushSize);
                const weight = falloff * falloff * this.brushStrength * 0.5;
                
                switch (this.brushType) {
                    case 'raise':
                        positions[i + 2] += weight;
                        break;
                    case 'lower':
                        positions[i + 2] -= weight;
                        break;
                    case 'smooth':
                        positions[i + 2] = this.smoothHeight(i, positions, segments, weight);
                        break;
                    case 'flatten':
                        positions[i + 2] += (point.y - positions[i + 2]) * weight * 0.1;
                        break;
                }
            }
        }
        
        this.tg.terrain.geometry.attributes.position.needsUpdate = true;
        this.tg.terrain.geometry.computeVertexNormals();
        this.updateTerrainColors();
    }
    
    smoothHeight(index, positions, segments, weight) {
        const row = Math.floor((index / 3) / (segments + 1));
        const col = (index / 3) % (segments + 1);
        let sum = 0;
        let count = 0;
        
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                const nr = row + dr;
                const nc = col + dc;
                if (nr >= 0 && nr <= segments && nc >= 0 && nc <= segments) {
                    const idx = (nr * (segments + 1) + nc) * 3;
                    sum += positions[idx + 2];
                    count++;
                }
            }
        }
        
        const avg = sum / count;
        return positions[index + 2] + (avg - positions[index + 2]) * weight;
    }
    
    updateTerrainColors() {
        const positions = this.tg.terrain.geometry.attributes.position.array;
        const colors = this.tg.terrain.geometry.attributes.color.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 1];
            const height = positions[i + 2];
            const color = this.tg.getTerrainColor(x, z, height);
            colors[i] = color.r;
            colors[i + 1] = color.g;
            colors[i + 2] = color.b;
        }
        
        this.tg.terrain.geometry.attributes.color.needsUpdate = true;
    }
    
    toggleEditMode(enabled) {
        this.isEditing = enabled;
        this.brushIndicator.visible = false;
        this.tg.controls.enabled = !enabled;
    }
}

class EnvironmentSystem {
    constructor(terrainGenerator) {
        this.tg = terrainGenerator;
        this.timeOfDay = 0.5;
        this.dayNightSpeed = 0.02;
        this.weather = 'clear';
        this.fogDensity = 0;
        this.rainParticles = null;
        this.snowParticles = null;
        
        this.createWeatherParticles();
        this.setupEventListeners();
    }
    
    createWeatherParticles() {
        const rainCount = 20000;
        const rainGeometry = new THREE.BufferGeometry();
        const rainPositions = new Float32Array(rainCount * 3 * 2);
        const rainVelocities = new Float32Array(rainCount);
        
        for (let i = 0; i < rainCount; i++) {
            const x = (Math.random() - 0.5) * 500;
            const y = Math.random() * 300;
            const z = (Math.random() - 0.5) * 500;
            
            rainPositions[i * 6] = x;
            rainPositions[i * 6 + 1] = y;
            rainPositions[i * 6 + 2] = z;
            rainPositions[i * 6 + 3] = x;
            rainPositions[i * 6 + 4] = y + 1;
            rainPositions[i * 6 + 5] = z;
            
            rainVelocities[i] = 200 + Math.random() * 150;
        }
        
        rainGeometry.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
        
        const rainMaterial = new THREE.LineBasicMaterial({
            color: 0x88bbff,
            transparent: true,
            opacity: 0.4
        });
        
        this.rainParticles = new THREE.LineSegments(rainGeometry, rainMaterial);
        this.rainParticles.visible = false;
        this.rainVelocities = rainVelocities;
        this.tg.scene.add(this.rainParticles);
        
        const snowCount = 10000;
        const snowGeometry = new THREE.BufferGeometry();
        const snowPositions = new Float32Array(snowCount * 3);
        const snowOffsets = new Float32Array(snowCount);
        const snowSpeeds = new Float32Array(snowCount);
        
        for (let i = 0; i < snowCount; i++) {
            snowPositions[i * 3] = (Math.random() - 0.5) * 500;
            snowPositions[i * 3 + 1] = Math.random() * 300;
            snowPositions[i * 3 + 2] = (Math.random() - 0.5) * 500;
            snowOffsets[i] = Math.random() * Math.PI * 2;
            snowSpeeds[i] = 15 + Math.random() * 25;
        }
        
        snowGeometry.setAttribute('position', new THREE.BufferAttribute(snowPositions, 3));
        
        const snowMaterial = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 3,
            transparent: true,
            opacity: 0.9,
            sizeAttenuation: false
        });
        
        this.snowParticles = new THREE.Points(snowGeometry, snowMaterial);
        this.snowParticles.visible = false;
        this.snowOffsets = snowOffsets;
        this.snowSpeeds = snowSpeeds;
        this.tg.scene.add(this.snowParticles);
    }
    
    setupEventListeners() {
        document.getElementById('timeOfDay').addEventListener('input', (e) => {
            this.timeOfDay = parseFloat(e.target.value);
        });
        
        document.getElementById('dayNightSpeed').addEventListener('input', (e) => {
            this.dayNightSpeed = parseFloat(e.target.value);
        });
        
        document.getElementById('weather').addEventListener('change', (e) => {
            this.setWeather(e.target.value);
        });
        
        document.getElementById('fogDensity').addEventListener('input', (e) => {
            this.fogDensity = parseFloat(e.target.value);
            this.updateFog();
        });
    }
    
    setWeather(type) {
        this.weather = type;
        this.rainParticles.visible = type === 'rain';
        this.snowParticles.visible = type === 'snow';
        this.updateFog();
    }
    
    updateFog() {
        let density = this.fogDensity * 0.005;
        if (this.weather === 'fog') density += 0.01;
        if (this.weather === 'rain') density += 0.003;
        if (this.weather === 'snow') density += 0.005;
        
        if (density > 0) {
            this.tg.scene.fog = new THREE.FogExp2(0xaaaaaa, density);
        } else {
            this.tg.scene.fog = null;
        }
    }
    
    update(delta, time) {
        if (this.dayNightSpeed > 0) {
            this.timeOfDay += delta * this.dayNightSpeed * 0.05;
            if (this.timeOfDay > 1) this.timeOfDay = 0;
            document.getElementById('timeOfDay').value = this.timeOfDay;
        }
        
        this.updateDayNightCycle();
        this.updateWeatherParticles(delta, time);
    }
    
    updateDayNightCycle() {
        const t = this.timeOfDay;
        let skyTop, skyBottom, sunColor, ambientIntensity, sunIntensity;
        
        if (t < 0.2) {
            const blend = t / 0.2;
            skyTop = new THREE.Color(0x0a0a20).lerp(new THREE.Color(0xffaa44), blend);
            skyBottom = new THREE.Color(0x0a0a15).lerp(new THREE.Color(0xffddaa), blend);
            sunColor = new THREE.Color(0x443366).lerp(new THREE.Color(0xffaa44), blend);
            ambientIntensity = 0.1 + blend * 0.2;
            sunIntensity = 0.2 + blend * 0.5;
        } else if (t < 0.35) {
            const blend = (t - 0.2) / 0.15;
            skyTop = new THREE.Color(0xffaa44).lerp(new THREE.Color(0x4488ff), blend);
            skyBottom = new THREE.Color(0xffddaa).lerp(new THREE.Color(0xaaddff), blend);
            sunColor = new THREE.Color(0xffaa44).lerp(new THREE.Color(0xffffee), blend);
            ambientIntensity = 0.3 + blend * 0.2;
            sunIntensity = 0.7 + blend * 0.3;
        } else if (t < 0.65) {
            skyTop = new THREE.Color(0x4488ff);
            skyBottom = new THREE.Color(0xaaddff);
            sunColor = new THREE.Color(0xffffee);
            ambientIntensity = 0.5;
            sunIntensity = 1;
        } else if (t < 0.8) {
            const blend = (t - 0.65) / 0.15;
            skyTop = new THREE.Color(0x4488ff).lerp(new THREE.Color(0xff6644), blend);
            skyBottom = new THREE.Color(0xaaddff).lerp(new THREE.Color(0xffbb88), blend);
            sunColor = new THREE.Color(0xffffee).lerp(new THREE.Color(0xff8844), blend);
            ambientIntensity = 0.5 - blend * 0.2;
            sunIntensity = 1 - blend * 0.5;
        } else {
            const blend = (t - 0.8) / 0.2;
            skyTop = new THREE.Color(0xff6644).lerp(new THREE.Color(0x0a0a20), blend);
            skyBottom = new THREE.Color(0xffbb88).lerp(new THREE.Color(0x0a0a15), blend);
            sunColor = new THREE.Color(0xff8844).lerp(new THREE.Color(0x443366), blend);
            ambientIntensity = 0.3 - blend * 0.2;
            sunIntensity = 0.5 - blend * 0.3;
        }
        
        this.tg.sky.material.uniforms.topColor.value = skyTop;
        this.tg.sky.material.uniforms.bottomColor.value = skyBottom;
        this.tg.sunLight.color = sunColor;
        this.tg.sunLight.intensity = sunIntensity;
        this.tg.ambientLight.intensity = ambientIntensity;
        
        const sunAngle = t * Math.PI * 2 - Math.PI / 2;
        this.tg.sunLight.position.set(
            Math.cos(sunAngle) * 100,
            Math.sin(sunAngle) * 100 + 20,
            50
        );
    }
    
    updateWeatherParticles(delta, time) {
        if (this.weather === 'rain') {
            const positions = this.rainParticles.geometry.attributes.position.array;
            for (let i = 0, j = 0; i < positions.length; i += 6, j++) {
                const fall = this.rainVelocities[j] * delta;
                
                positions[i + 1] -= fall;
                positions[i + 4] -= fall;
                
                if (positions[i + 1] < -30) {
                    const x = (Math.random() - 0.5) * 500;
                    const y = 250 + Math.random() * 100;
                    const z = (Math.random() - 0.5) * 500;
                    
                    positions[i] = x;
                    positions[i + 1] = y;
                    positions[i + 2] = z;
                    positions[i + 3] = x;
                    positions[i + 4] = y + 1.5;
                    positions[i + 5] = z;
                }
            }
            this.rainParticles.geometry.attributes.position.needsUpdate = true;
        }
        
        if (this.weather === 'snow') {
            const positions = this.snowParticles.geometry.attributes.position.array;
            for (let i = 0, j = 0; i < positions.length; i += 3, j++) {
                positions[i] += Math.sin(time * 2 + this.snowOffsets[j]) * 0.5;
                positions[i + 1] -= this.snowSpeeds[j] * delta;
                
                if (positions[i + 1] < -30) {
                    positions[i] = (Math.random() - 0.5) * 500;
                    positions[i + 1] = 250 + Math.random() * 100;
                    positions[i + 2] = (Math.random() - 0.5) * 500;
                }
            }
            this.snowParticles.geometry.attributes.position.needsUpdate = true;
        }
    }
}

class VegetationSystem {
    constructor(terrainGenerator) {
        this.tg = terrainGenerator;
        this.trees = [];
        this.grass = null;
        this.treeCount = 200;
        this.grassCount = 5000;
        this.density = 0.5;
        
        this.setupEventListeners();
    }
    
    setupEventListeners() {
        document.getElementById('treeCount').addEventListener('input', (e) => {
            this.treeCount = parseInt(e.target.value);
            this.generateVegetation();
        });
        
        document.getElementById('grassCount').addEventListener('input', (e) => {
            this.grassCount = parseInt(e.target.value);
            this.generateVegetation();
        });
        
        document.getElementById('vegetationDensity').addEventListener('input', (e) => {
            this.density = parseFloat(e.target.value);
            this.generateVegetation();
        });
        
        document.getElementById('generateVegetation').addEventListener('click', () => {
            this.generateVegetation();
        });
    }
    
    generateVegetation() {
        this.clearVegetation();
        this.generateTrees();
        this.generateGrass();
    }
    
    clearVegetation() {
        this.trees.forEach(tree => this.tg.scene.remove(tree));
        this.trees = [];
        if (this.grass) {
            this.tg.scene.remove(this.grass);
            this.grass.geometry.dispose();
            this.grass.material.dispose();
            this.grass = null;
        }
    }
    
    generateTrees() {
        const actualCount = Math.floor(this.treeCount * this.density);
        
        for (let i = 0; i < actualCount; i++) {
            const x = (Math.random() - 0.5) * 240;
            const z = (Math.random() - 0.5) * 240;
            const height = this.tg.getHeight(x, z);
            
            if (height > this.tg.waterLevel + 2 && height < this.tg.heightScale * 0.6) {
                if (Math.random() > 0.3) {
                    this.createTree(x, height, z);
                }
            }
        }
    }
    
    createTree(x, y, z) {
        const treeGroup = new THREE.Group();
        
        const trunkHeight = 3 + Math.random() * 3;
        const trunkGeometry = new THREE.CylinderGeometry(0.3, 0.5, trunkHeight, 8);
        const trunkMaterial = new THREE.MeshPhongMaterial({ color: 0x8B4513 });
        const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
        trunk.position.y = trunkHeight / 2;
        trunk.castShadow = true;
        treeGroup.add(trunk);
        
        const foliageType = Math.floor(Math.random() * 3);
        
        if (foliageType === 0) {
            const foliageGeometry = new THREE.SphereGeometry(2, 8, 6);
            const foliageMaterial = new THREE.MeshPhongMaterial({ color: 0x228B22 });
            const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
            foliage.position.y = trunkHeight + 1;
            foliage.scale.set(1, 1.2, 1);
            foliage.castShadow = true;
            treeGroup.add(foliage);
        } else if (foliageType === 1) {
            for (let j = 0; j < 3; j++) {
                const foliageGeometry = new THREE.ConeGeometry(2 - j * 0.3, 2, 8);
                const foliageMaterial = new THREE.MeshPhongMaterial({ color: 0x2E8B57 });
                const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
                foliage.position.y = trunkHeight + j * 1.2 + 0.5;
                foliage.scale.set(1 - j * 0.15, 1, 1 - j * 0.15);
                foliage.castShadow = true;
                treeGroup.add(foliage);
            }
        } else {
            const foliageGeometry = new THREE.ConeGeometry(1.5, 4, 6);
            const foliageMaterial = new THREE.MeshPhongMaterial({ color: 0x3CB371 });
            const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
            foliage.position.y = trunkHeight + 1.5;
            foliage.castShadow = true;
            treeGroup.add(foliage);
        }
        
        treeGroup.position.set(x, y, z);
        treeGroup.rotation.y = Math.random() * Math.PI * 2;
        treeGroup.scale.setScalar(0.7 + Math.random() * 0.6);
        
        this.trees.push(treeGroup);
        this.tg.scene.add(treeGroup);
    }
    
    generateGrass() {
        const actualCount = Math.floor(this.grassCount * this.density);
        
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(actualCount * 3);
        const colors = new Float32Array(actualCount * 3);
        
        let index = 0;
        
        for (let i = 0; i < actualCount; i++) {
            const x = (Math.random() - 0.5) * 240;
            const z = (Math.random() - 0.5) * 240;
            const height = this.tg.getHeight(x, z);
            
            if (height > this.tg.waterLevel + 1 && height < this.tg.heightScale * 0.4) {
                positions[index] = x;
                positions[index + 1] = height + 0.1;
                positions[index + 2] = z;
                
                const shade = 0.5 + Math.random() * 0.5;
                colors[index] = 0.1 + Math.random() * 0.1;
                colors[index + 1] = shade * 0.5;
                colors[index + 2] = 0.1;
                
                index += 3;
            }
        }
        
        geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(0, index), 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors.slice(0, index), 3));
        
        const material = new THREE.PointsMaterial({
            size: 0.5,
            vertexColors: true,
            transparent: true,
            opacity: 0.8
        });
        
        this.grass = new THREE.Points(geometry, material);
        this.tg.scene.add(this.grass);
    }
}

class FeatureGenerator {
    constructor(terrainGenerator) {
        this.tg = terrainGenerator;
        this.setupEventListeners();
    }
    
    setupEventListeners() {
        document.getElementById('addRiver').addEventListener('click', () => this.addRiver());
        document.getElementById('addLake').addEventListener('click', () => this.addLake());
        document.getElementById('addRoad').addEventListener('click', () => this.addRoad());
    }
    
    addRiver() {
        const positions = this.tg.terrain.geometry.attributes.position.array;
        const segments = 255;
        
        let startX = (Math.random() - 0.5) * 200;
        let startZ = (Math.random() - 0.5) * 200;
        
        let x = startX;
        let z = startZ;
        
        for (let i = 0; i < 100; i++) {
            for (let j = 0; j < positions.length; j += 3) {
                const px = positions[j];
                const pz = positions[j + 1];
                const dist = Math.sqrt((px - x) ** 2 + (pz - z) ** 2);
                
                if (dist < 3) {
                    positions[j + 2] -= (3 - dist) * 0.5;
                }
            }
            
            x += (Math.random() - 0.5) * 5;
            z += 2;
            
            if (Math.abs(x) > 128 || Math.abs(z) > 128) break;
        }
        
        this.tg.terrain.geometry.attributes.position.needsUpdate = true;
        this.tg.terrain.geometry.computeVertexNormals();
        this.tg.editor.updateTerrainColors();
    }
    
    addLake() {
        const positions = this.tg.terrain.geometry.attributes.position.array;
        
        const centerX = (Math.random() - 0.5) * 150;
        const centerZ = (Math.random() - 0.5) * 150;
        const radius = 15 + Math.random() * 20;
        
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 1];
            const dist = Math.sqrt((x - centerX) ** 2 + (z - centerZ) ** 2);
            
            if (dist < radius) {
                const edge = Math.max(0, radius - dist);
                positions[i + 2] = Math.min(positions[i + 2], this.tg.waterLevel - 1 + edge * 0.1);
            }
        }
        
        this.tg.terrain.geometry.attributes.position.needsUpdate = true;
        this.tg.terrain.geometry.computeVertexNormals();
        this.tg.editor.updateTerrainColors();
    }
    
    addRoad() {
        const positions = this.tg.terrain.geometry.attributes.position.array;
        
        const startX = (Math.random() - 0.5) * 200;
        const startZ = -120;
        const endX = (Math.random() - 0.5) * 200;
        const endZ = 120;
        
        for (let t = 0; t <= 1; t += 0.01) {
            const x = startX + (endX - startX) * t + Math.sin(t * Math.PI * 3) * 10;
            const z = startZ + (endZ - startZ) * t;
            
            for (let i = 0; i < positions.length; i += 3) {
                const px = positions[i];
                const pz = positions[i + 1];
                const dist = Math.sqrt((px - x) ** 2 + (pz - z) ** 2);
                
                if (dist < 2) {
                    positions[i + 2] += -0.5 + (2 - dist) * 0.2;
                }
            }
        }
        
        this.tg.terrain.geometry.attributes.position.needsUpdate = true;
        this.tg.terrain.geometry.computeVertexNormals();
        this.tg.editor.updateTerrainColors();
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
        
        this.editor = new TerrainEditor(this);
        this.environment = new EnvironmentSystem(this);
        this.vegetation = new VegetationSystem(this);
        this.features = new FeatureGenerator(this);
        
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
        
        this.ambientLight = new THREE.AmbientLight(0x404040, 0.5);
        this.scene.add(this.ambientLight);
        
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
        
        if (this.vegetation) {
            this.vegetation.generateVegetation();
        }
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
        
        document.getElementById('editModeBtn').addEventListener('click', (e) => {
            const isEditing = !e.target.classList.contains('active');
            e.target.classList.toggle('active');
            this.editor.toggleEditMode(isEditing);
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
        const delta = this.clock.getDelta();
        
        this.water.position.y = this.waterLevel + Math.sin(time * 0.5) * 0.2;
        
        this.environment.update(delta, time);
        
        this.updateFlyMode();
        this.controls.update();
        this.updateInfo();
        this.updateFPS();
        
        this.renderer.render(this.scene, this.camera);
    }
}

new TerrainGenerator();
