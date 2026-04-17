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
        this.terrainGenerator = terrainGenerator;
        this.enabled = false;
        this.brushSize = 10;
        this.brushStrength = 2;
        this.brushMode = 'raise';
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.isEditing = false;
        this.brushIndicator = null;
        this.terrainFeatures = [];
        this.currentFeature = null;
        this.featurePoints = [];
        this.featureMarkers = [];
        this.featurePreview = null;
        
        this.createBrushIndicator();
        this.setupEventListeners();
    }
    
    createBrushIndicator() {
        const geometry = new THREE.RingGeometry(0.8, 1, 32);
        const material = new THREE.MeshBasicMaterial({
            color: 0x00ff00,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.7
        });
        this.brushIndicator = new THREE.Mesh(geometry, material);
        this.brushIndicator.rotation.x = -Math.PI / 2;
        this.brushIndicator.visible = false;
        this.terrainGenerator.scene.add(this.brushIndicator);
    }
    
    setupEventListeners() {
        const canvas = this.terrainGenerator.renderer.domElement;
        
        canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
        canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
        canvas.addEventListener('mouseup', () => this.onMouseUp());
        
        document.getElementById('editorToggle').addEventListener('click', () => this.toggle());
        document.getElementById('brushSize').addEventListener('input', (e) => {
            this.brushSize = parseFloat(e.target.value);
            this.updateBrushIndicator();
        });
        document.getElementById('brushStrength').addEventListener('input', (e) => {
            this.brushStrength = parseFloat(e.target.value);
        });
        document.getElementById('brushMode').addEventListener('change', (e) => {
            this.brushMode = e.target.value;
            this.updateBrushColor();
        });
        
        document.getElementById('addRiver').addEventListener('click', () => this.startFeature('river'));
        document.getElementById('addLake').addEventListener('click', () => this.startFeature('lake'));
        document.getElementById('addRoad').addEventListener('click', () => this.startFeature('road'));
        document.getElementById('finishFeature').addEventListener('click', () => this.finishFeature());
        document.getElementById('cancelFeature').addEventListener('click', () => this.cancelFeature());
    }
    
    toggle() {
        this.enabled = !this.enabled;
        const btn = document.getElementById('editorToggle');
        const panel = document.getElementById('editorPanel');
        
        if (this.enabled) {
            btn.classList.add('active');
            btn.textContent = '关闭编辑器';
            panel.style.display = 'block';
            this.terrainGenerator.controls.enabled = false;
        } else {
            btn.classList.remove('active');
            btn.textContent = '开启编辑器';
            panel.style.display = 'none';
            this.terrainGenerator.controls.enabled = true;
            this.brushIndicator.visible = false;
        }
    }
    
    onMouseMove(event) {
        if (!this.enabled) return;
        
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        
        this.raycaster.setFromCamera(this.mouse, this.terrainGenerator.camera);
        const intersects = this.raycaster.intersectObject(this.terrainGenerator.terrain);
        
        if (intersects.length > 0) {
            const point = intersects[0].point;
            this.brushIndicator.position.set(point.x, point.y + 0.5, point.z);
            this.brushIndicator.visible = true;
            
            if (this.isEditing) {
                this.editTerrain(point);
            }
            
            if (this.currentFeature) {
                this.updateFeaturePreview(point);
            }
        } else {
            this.brushIndicator.visible = false;
        }
    }
    
    onMouseDown(event) {
        if (!this.enabled || event.button !== 0) return;
        
        if (this.currentFeature) {
            this.addFeaturePoint();
        } else {
            this.isEditing = true;
            
            this.raycaster.setFromCamera(this.mouse, this.terrainGenerator.camera);
            const intersects = this.raycaster.intersectObject(this.terrainGenerator.terrain);
            
            if (intersects.length > 0) {
                this.editTerrain(intersects[0].point);
            }
        }
    }
    
    onMouseUp() {
        this.isEditing = false;
    }
    
    editTerrain(point) {
        const geometry = this.terrainGenerator.terrain.geometry;
        const positions = geometry.attributes.position.array;
        const colors = geometry.attributes.color.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const vx = positions[i];
            const vy = positions[i + 1];
            const vz = positions[i + 2];
            
            const worldX = vx;
            const worldZ = vy;
            
            const dx = worldX - point.x;
            const dz = worldZ - point.z;
            const distance = Math.sqrt(dx * dx + dz * dz);
            
            if (distance < this.brushSize) {
                const falloff = 1 - (distance / this.brushSize);
                const strength = this.brushStrength * falloff * 0.1;
                
                let delta = 0;
                if (this.brushMode === 'raise') {
                    delta = strength;
                } else if (this.brushMode === 'lower') {
                    delta = -strength;
                } else if (this.brushMode === 'smooth') {
                    let avgHeight = 0;
                    let count = 0;
                    
                    for (let j = 0; j < positions.length; j += 3) {
                        const nx = positions[j];
                        const ny = positions[j + 1];
                        const ndx = nx - worldX;
                        const ndz = ny - worldZ;
                        const ndist = Math.sqrt(ndx * ndx + ndz * ndz);
                        
                        if (ndist < this.brushSize * 0.5) {
                            avgHeight += positions[j + 2];
                            count++;
                        }
                    }
                    
                    if (count > 0) {
                        avgHeight /= count;
                        delta = (avgHeight - vz) * strength * 0.5;
                    }
                } else if (this.brushMode === 'flatten') {
                    delta = (this.terrainGenerator.waterLevel - vz) * strength * 0.3;
                }
                
                positions[i + 2] += delta;
                
                const newColor = this.terrainGenerator.getTerrainColor(
                    worldX, 
                    worldZ, 
                    positions[i + 2]
                );
                colors[i] = newColor.r;
                colors[i + 1] = newColor.g;
                colors[i + 2] = newColor.b;
            }
        }
        
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
        geometry.computeVertexNormals();
    }
    
    updateBrushIndicator() {
        const scale = this.brushSize;
        this.brushIndicator.scale.set(scale, scale, scale);
    }
    
    updateBrushColor() {
        const colors = {
            raise: 0x00ff00,
            lower: 0xff0000,
            smooth: 0x0088ff,
            flatten: 0xffff00
        };
        this.brushIndicator.material.color.setHex(colors[this.brushMode] || 0x00ff00);
    }
    
    startFeature(type) {
        this.currentFeature = type;
        this.featurePoints = [];
        document.getElementById('featureControls').style.display = 'block';
        
        const instructions = {
            river: '点击地形添加河流路径点',
            lake: '点击地形添加湖泊边界点',
            road: '点击地形添加道路路径点'
        };
        
        document.getElementById('featureInstructions').textContent = instructions[type];
    }
    
    addFeaturePoint() {
        this.raycaster.setFromCamera(this.mouse, this.terrainGenerator.camera);
        const intersects = this.raycaster.intersectObject(this.terrainGenerator.terrain);
        
        if (intersects.length > 0) {
            const point = intersects[0].point.clone();
            this.featurePoints.push(point);
            
            this.createPointMarker(point);
        }
    }
    
    createPointMarker(point) {
        const geometry = new THREE.SphereGeometry(1, 16, 16);
        const material = new THREE.MeshBasicMaterial({ color: 0xff0000 });
        const marker = new THREE.Mesh(geometry, material);
        marker.position.copy(point);
        marker.position.y += 1;
        this.terrainGenerator.scene.add(marker);
        this.featureMarkers.push(marker);
    }
    
    updateFeaturePreview(point) {
        if (this.featurePreview) {
            this.terrainGenerator.scene.remove(this.featurePreview);
        }
        
        if (this.featurePoints.length > 0) {
            const points = [...this.featurePoints, point];
            
            if (this.currentFeature === 'river' || this.currentFeature === 'road') {
                const curve = new THREE.CatmullRomCurve3(points);
                const geometry = new THREE.TubeGeometry(curve, 64, 2, 8, false);
                const material = new THREE.MeshBasicMaterial({
                    color: this.currentFeature === 'river' ? 0x0077be : 0x8b4513,
                    transparent: true,
                    opacity: 0.5
                });
                this.featurePreview = new THREE.Mesh(geometry, material);
            } else if (this.currentFeature === 'lake' && points.length >= 3) {
                const shape = new THREE.Shape();
                shape.moveTo(points[0].x, points[0].z);
                for (let i = 1; i < points.length; i++) {
                    shape.lineTo(points[i].x, points[i].z);
                }
                shape.lineTo(points[0].x, points[0].z);
                
                const geometry = new THREE.ShapeGeometry(shape);
                const material = new THREE.MeshBasicMaterial({
                    color: 0x0077be,
                    transparent: true,
                    opacity: 0.5,
                    side: THREE.DoubleSide
                });
                this.featurePreview = new THREE.Mesh(geometry, material);
                this.featurePreview.rotation.x = -Math.PI / 2;
                this.featurePreview.position.y = this.terrainGenerator.waterLevel + 0.5;
            }
            
            if (this.featurePreview) {
                this.terrainGenerator.scene.add(this.featurePreview);
            }
        }
    }
    
    finishFeature() {
        if (!this.currentFeature || this.featurePoints.length < 2) return;
        
        if (this.currentFeature === 'river') {
            this.createRiver();
        } else if (this.currentFeature === 'lake') {
            this.createLake();
        } else if (this.currentFeature === 'road') {
            this.createRoad();
        }
        
        this.clearFeatureMarkers();
        this.cancelFeature();
    }
    
    createRiver() {
        const curve = new THREE.CatmullRomCurve3(this.featurePoints);
        const geometry = new THREE.TubeGeometry(curve, 64, 3, 8, false);
        const material = new THREE.MeshPhongMaterial({
            color: 0x0077be,
            transparent: true,
            opacity: 0.8,
            shininess: 100
        });
        const river = new THREE.Mesh(geometry, material);
        this.terrainGenerator.scene.add(river);
        this.terrainFeatures.push(river);
        
        this.carveTerrainAlongCurve(curve, 2, 3);
    }
    
    createLake() {
        if (this.featurePoints.length < 3) return;
        
        const shape = new THREE.Shape();
        shape.moveTo(this.featurePoints[0].x, this.featurePoints[0].z);
        for (let i = 1; i < this.featurePoints.length; i++) {
            shape.lineTo(this.featurePoints[i].x, this.featurePoints[i].z);
        }
        
        const geometry = new THREE.ShapeGeometry(shape);
        const material = new THREE.MeshPhongMaterial({
            color: 0x0077be,
            transparent: true,
            opacity: 0.8,
            shininess: 100,
            side: THREE.DoubleSide
        });
        const lake = new THREE.Mesh(geometry, material);
        lake.rotation.x = -Math.PI / 2;
        lake.position.y = this.terrainGenerator.waterLevel;
        this.terrainGenerator.scene.add(lake);
        this.terrainFeatures.push(lake);
        
        this.carveLakeArea(shape);
    }
    
    createRoad() {
        const curve = new THREE.CatmullRomCurve3(this.featurePoints);
        const geometry = new THREE.TubeGeometry(curve, 64, 4, 8, false);
        const material = new THREE.MeshPhongMaterial({
            color: 0x8b4513,
            flatShading: true
        });
        const road = new THREE.Mesh(geometry, material);
        this.terrainGenerator.scene.add(road);
        this.terrainFeatures.push(road);
        
        this.flattenTerrainAlongCurve(curve, 5);
    }
    
    carveTerrainAlongCurve(curve, depth, width) {
        const geometry = this.terrainGenerator.terrain.geometry;
        const positions = geometry.attributes.position.array;
        
        for (let i = 0; i < 100; i++) {
            const point = curve.getPoint(i / 100);
            
            for (let j = 0; j < positions.length; j += 3) {
                const dx = positions[j] - point.x;
                const dz = positions[j + 1] - point.z;
                const dist = Math.sqrt(dx * dx + dz * dz);
                
                if (dist < width) {
                    positions[j + 2] = Math.min(positions[j + 2], this.terrainGenerator.waterLevel - depth);
                }
            }
        }
        
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
    }
    
    carveLakeArea(shape) {
        const geometry = this.terrainGenerator.terrain.geometry;
        const positions = geometry.attributes.position.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const x = positions[i];
            const z = positions[i + 1];
            
            if (shape.containsPoint(new THREE.Vector2(x, z))) {
                positions[i + 2] = this.terrainGenerator.waterLevel - 2;
            }
        }
        
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
    }
    
    flattenTerrainAlongCurve(curve, width) {
        const geometry = this.terrainGenerator.terrain.geometry;
        const positions = geometry.attributes.position.array;
        
        for (let i = 0; i < 100; i++) {
            const point = curve.getPoint(i / 100);
            
            for (let j = 0; j < positions.length; j += 3) {
                const dx = positions[j] - point.x;
                const dz = positions[j + 1] - point.z;
                const dist = Math.sqrt(dx * dx + dz * dz);
                
                if (dist < width) {
                    positions[j + 2] = point.y;
                }
            }
        }
        
        geometry.attributes.position.needsUpdate = true;
        geometry.computeVertexNormals();
    }
    
    clearFeatureMarkers() {
        this.featureMarkers.forEach(marker => {
            this.terrainGenerator.scene.remove(marker);
            marker.geometry.dispose();
            marker.material.dispose();
        });
        this.featureMarkers = [];
    }
    
    cancelFeature() {
        this.currentFeature = null;
        this.featurePoints = [];
        document.getElementById('featureControls').style.display = 'none';
        
        if (this.featurePreview) {
            this.terrainGenerator.scene.remove(this.featurePreview);
            this.featurePreview = null;
        }
        
        this.clearFeatureMarkers();
    }
}

class EnvironmentSystem {
    constructor(terrainGenerator) {
        this.terrainGenerator = terrainGenerator;
        this.timeOfDay = 12;
        this.daySpeed = 1;
        this.autoDayNight = false;
        this.weather = 'clear';
        this.weatherParticles = null;
        this.vegetation = [];
        this.maxTrees = 200;
        this.maxGrass = 500;
        
        this.setupEventListeners();
        this.createFog();
    }
    
    setupEventListeners() {
        document.getElementById('timeOfDay').addEventListener('input', (e) => {
            this.timeOfDay = parseFloat(e.target.value);
            this.updateDayNightCycle();
        });
        
        document.getElementById('daySpeed').addEventListener('input', (e) => {
            this.daySpeed = parseFloat(e.target.value);
        });
        
        document.getElementById('autoDayNight').addEventListener('change', (e) => {
            this.autoDayNight = e.target.checked;
        });
        
        document.getElementById('weather').addEventListener('change', (e) => {
            this.setWeather(e.target.value);
        });
        
        document.getElementById('generateVegetation').addEventListener('click', () => {
            this.generateVegetation();
        });
        
        document.getElementById('clearVegetation').addEventListener('click', () => {
            this.clearVegetation();
        });
    }
    
    createFog() {
        this.sceneFog = new THREE.Fog(0x87ceeb, 100, 800);
        this.terrainGenerator.scene.fog = this.sceneFog;
    }
    
    updateDayNightCycle() {
        const normalizedTime = this.timeOfDay / 24;
        const sunAngle = normalizedTime * Math.PI * 2 - Math.PI / 2;
        
        const sunRadius = 200;
        this.terrainGenerator.sunLight.position.x = Math.cos(sunAngle) * sunRadius;
        this.terrainGenerator.sunLight.position.y = Math.sin(sunAngle) * sunRadius;
        this.terrainGenerator.sunLight.position.z = 50;
        
        let sunIntensity, ambientIntensity;
        let skyTopColor, skyBottomColor;
        let fogColor;
        
        if (this.timeOfDay >= 6 && this.timeOfDay < 8) {
            const t = (this.timeOfDay - 6) / 2;
            sunIntensity = THREE.MathUtils.lerp(0.3, 1, t);
            ambientIntensity = THREE.MathUtils.lerp(0.2, 0.5, t);
            skyTopColor = new THREE.Color().lerpColors(
                new THREE.Color(0x1a1a3a),
                new THREE.Color(0xff7e47),
                t
            );
            skyBottomColor = new THREE.Color().lerpColors(
                new THREE.Color(0x0a0a1a),
                new THREE.Color(0xffd4a3),
                t
            );
            fogColor = new THREE.Color().lerpColors(
                new THREE.Color(0x2a2a4a),
                new THREE.Color(0xffb366),
                t
            );
        } else if (this.timeOfDay >= 8 && this.timeOfDay < 18) {
            sunIntensity = 1;
            ambientIntensity = 0.5;
            skyTopColor = new THREE.Color(0x0077ff);
            skyBottomColor = new THREE.Color(0xffffff);
            fogColor = new THREE.Color(0x87ceeb);
        } else if (this.timeOfDay >= 18 && this.timeOfDay < 20) {
            const t = (this.timeOfDay - 18) / 2;
            sunIntensity = THREE.MathUtils.lerp(1, 0.3, t);
            ambientIntensity = THREE.MathUtils.lerp(0.5, 0.2, t);
            skyTopColor = new THREE.Color().lerpColors(
                new THREE.Color(0x0077ff),
                new THREE.Color(0xff4500),
                t
            );
            skyBottomColor = new THREE.Color().lerpColors(
                new THREE.Color(0xffffff),
                new THREE.Color(0xff6b35),
                t
            );
            fogColor = new THREE.Color().lerpColors(
                new THREE.Color(0x87ceeb),
                new THREE.Color(0xff6b35),
                t
            );
        } else {
            sunIntensity = 0.3;
            ambientIntensity = 0.2;
            skyTopColor = new THREE.Color(0x0a0a2a);
            skyBottomColor = new THREE.Color(0x1a1a3a);
            fogColor = new THREE.Color(0x1a1a3a);
        }
        
        this.terrainGenerator.sunLight.intensity = sunIntensity;
        this.terrainGenerator.scene.children[0].intensity = ambientIntensity;
        
        this.terrainGenerator.sky.material.uniforms.topColor.value = skyTopColor;
        this.terrainGenerator.sky.material.uniforms.bottomColor.value = skyBottomColor;
        
        this.sceneFog.color = fogColor;
        
        const sunColor = new THREE.Color();
        if (this.timeOfDay >= 6 && this.timeOfDay < 8) {
            sunColor.lerpColors(new THREE.Color(0xff4500), new THREE.Color(0xffffff), (this.timeOfDay - 6) / 2);
        } else if (this.timeOfDay >= 18 && this.timeOfDay < 20) {
            sunColor.lerpColors(new THREE.Color(0xffffff), new THREE.Color(0xff4500), (this.timeOfDay - 18) / 2);
        } else if (this.timeOfDay >= 8 && this.timeOfDay < 18) {
            sunColor.setHex(0xffffff);
        } else {
            sunColor.setHex(0x4a4a8a);
        }
        this.terrainGenerator.sunLight.color = sunColor;
    }
    
    setWeather(type) {
        this.weather = type;
        
        if (this.weatherParticles) {
            this.terrainGenerator.scene.remove(this.weatherParticles);
            this.weatherParticles.geometry.dispose();
            this.weatherParticles.material.dispose();
            this.weatherParticles = null;
        }
        
        if (type === 'rain') {
            this.createRain();
        } else if (type === 'snow') {
            this.createSnow();
        } else if (type === 'fog') {
            this.createDenseFog();
        } else {
            this.sceneFog.near = 100;
            this.sceneFog.far = 800;
        }
    }
    
    createRain() {
        const particleCount = 5000;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const velocities = new Float32Array(particleCount);
        
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 400;
            positions[i * 3 + 1] = Math.random() * 200;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 400;
            velocities[i] = 2 + Math.random() * 2;
        }
        
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.userData.velocities = velocities;
        
        const material = new THREE.PointsMaterial({
            color: 0xaaaaaa,
            size: 0.5,
            transparent: true,
            opacity: 0.6
        });
        
        this.weatherParticles = new THREE.Points(geometry, material);
        this.terrainGenerator.scene.add(this.weatherParticles);
        
        this.sceneFog.near = 50;
        this.sceneFog.far = 300;
    }
    
    createSnow() {
        const particleCount = 3000;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const velocities = new Float32Array(particleCount);
        
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 400;
            positions[i * 3 + 1] = Math.random() * 200;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 400;
            velocities[i] = 0.5 + Math.random() * 0.5;
        }
        
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.userData.velocities = velocities;
        
        const material = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 1.5,
            transparent: true,
            opacity: 0.8
        });
        
        this.weatherParticles = new THREE.Points(geometry, material);
        this.terrainGenerator.scene.add(this.weatherParticles);
        
        this.sceneFog.near = 30;
        this.sceneFog.far = 200;
    }
    
    createDenseFog() {
        this.sceneFog.near = 10;
        this.sceneFog.far = 100;
    }
    
    updateWeather() {
        if (!this.weatherParticles) return;
        
        const positions = this.weatherParticles.geometry.attributes.position.array;
        const velocities = this.weatherParticles.geometry.userData.velocities;
        
        for (let i = 0; i < positions.length / 3; i++) {
            positions[i * 3 + 1] -= velocities[i];
            
            if (this.weather === 'snow') {
                positions[i * 3] += Math.sin(Date.now() * 0.001 + i) * 0.1;
            }
            
            if (positions[i * 3 + 1] < -10) {
                positions[i * 3 + 1] = 200;
                positions[i * 3] = (Math.random() - 0.5) * 400;
                positions[i * 3 + 2] = (Math.random() - 0.5) * 400;
            }
        }
        
        this.weatherParticles.geometry.attributes.position.needsUpdate = true;
    }
    
    generateVegetation() {
        this.clearVegetation();
        
        this.generateTrees();
        this.generateGrass();
    }
    
    generateTrees() {
        const treeCount = this.maxTrees;
        const terrain = this.terrainGenerator.terrain;
        
        if (!terrain) return;
        
        const positions = terrain.geometry.attributes.position.array;
        
        for (let i = 0; i < treeCount; i++) {
            const index = Math.floor(Math.random() * (positions.length / 3)) * 3;
            const x = positions[index];
            const z = positions[index + 1];
            const y = positions[index + 2];
            
            if (y > this.terrainGenerator.waterLevel + 2 && y < this.terrainGenerator.heightScale * 0.7) {
                const tree = this.createTree(x, y, z);
                this.vegetation.push(tree);
            }
        }
    }
    
    createTree(x, y, z) {
        const group = new THREE.Group();
        
        const trunkHeight = 3 + Math.random() * 4;
        const trunkGeometry = new THREE.CylinderGeometry(0.3, 0.5, trunkHeight, 8);
        const trunkMaterial = new THREE.MeshPhongMaterial({ color: 0x8b4513 });
        const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
        trunk.position.y = trunkHeight / 2;
        trunk.castShadow = true;
        group.add(trunk);
        
        const foliageSize = 2 + Math.random() * 2;
        const foliageGeometry = new THREE.ConeGeometry(foliageSize, foliageSize * 2, 8);
        const foliageMaterial = new THREE.MeshPhongMaterial({ 
            color: 0x228b22,
            flatShading: true
        });
        const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
        foliage.position.y = trunkHeight + foliageSize;
        foliage.castShadow = true;
        group.add(foliage);
        
        group.position.set(x, y, z);
        this.terrainGenerator.scene.add(group);
        
        return group;
    }
    
    generateGrass() {
        const grassCount = this.maxGrass;
        const terrain = this.terrainGenerator.terrain;
        
        if (!terrain) return;
        
        const positions = terrain.geometry.attributes.position.array;
        
        for (let i = 0; i < grassCount; i++) {
            const index = Math.floor(Math.random() * (positions.length / 3)) * 3;
            const x = positions[index];
            const z = positions[index + 1];
            const y = positions[index + 2];
            
            if (y > this.terrainGenerator.waterLevel + 1 && y < this.terrainGenerator.heightScale * 0.5) {
                const grass = this.createGrassBlade(x, y, z);
                this.vegetation.push(grass);
            }
        }
    }
    
    createGrassBlade(x, y, z) {
        const geometry = new THREE.ConeGeometry(0.1, 0.5 + Math.random() * 0.5, 4);
        const material = new THREE.MeshPhongMaterial({
            color: new THREE.Color().setHSL(0.3, 0.7, 0.3 + Math.random() * 0.2),
            flatShading: true
        });
        const grass = new THREE.Mesh(geometry, material);
        grass.position.set(x, y + 0.25, z);
        grass.rotation.x = (Math.random() - 0.5) * 0.3;
        grass.rotation.z = (Math.random() - 0.5) * 0.3;
        
        this.terrainGenerator.scene.add(grass);
        return grass;
    }
    
    clearVegetation() {
        this.vegetation.forEach(obj => {
            this.terrainGenerator.scene.remove(obj);
            if (obj.geometry) obj.geometry.dispose();
            if (obj.material) obj.material.dispose();
            if (obj.children) {
                obj.children.forEach(child => {
                    if (child.geometry) child.geometry.dispose();
                    if (child.material) child.material.dispose();
                });
            }
        });
        this.vegetation = [];
    }
    
    update(deltaTime) {
        if (this.autoDayNight) {
            this.timeOfDay += deltaTime * this.daySpeed * 0.01;
            if (this.timeOfDay >= 24) this.timeOfDay = 0;
            
            document.getElementById('timeOfDay').value = this.timeOfDay;
            this.updateDayNightCycle();
        }
        
        this.updateWeather();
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
        
        this.editor = new TerrainEditor(this);
        this.environment = new EnvironmentSystem(this);
        this.setupUI();
        
        this.animate();
    }
    
    setupUI() {
        document.getElementById('brushSize').addEventListener('input', (e) => {
            document.getElementById('brushSizeValue').textContent = e.target.value;
        });
        
        document.getElementById('brushStrength').addEventListener('input', (e) => {
            document.getElementById('brushStrengthValue').textContent = e.target.value;
        });
        
        document.getElementById('timeOfDay').addEventListener('input', (e) => {
            const hours = Math.floor(e.target.value);
            const minutes = Math.floor((e.target.value - hours) * 60);
            document.getElementById('timeValue').textContent = 
                `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
        });
        
        document.getElementById('daySpeed').addEventListener('input', (e) => {
            document.getElementById('daySpeedValue').textContent = e.target.value;
        });
        
        document.getElementById('helpBtn').addEventListener('click', () => {
            document.getElementById('helpPanel').style.display = 'block';
        });
        
        document.getElementById('closeHelp').addEventListener('click', () => {
            document.getElementById('helpPanel').style.display = 'none';
        });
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
            this.environment.clearVegetation();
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
        
        const deltaTime = this.clock.getDelta();
        
        this.water.position.y = this.waterLevel + Math.sin(this.clock.getElapsedTime() * 0.5) * 0.2;
        
        this.updateFlyMode();
        this.controls.update();
        this.updateInfo();
        this.updateFPS();
        
        this.environment.update(deltaTime);
        
        this.renderer.render(this.scene, this.camera);
    }
}

new TerrainGenerator();
