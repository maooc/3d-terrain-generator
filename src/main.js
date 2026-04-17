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
        this.terrainGen = terrainGenerator;
        this.active = false;
        this.tool = 'raise';
        this.brushSize = 10;
        this.brushStrength = 1;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.isMouseDown = false;
        
        this.setupBrushIndicator();
        this.setupEventListeners();
    }
    
    setupBrushIndicator() {
        const geometry = new THREE.RingGeometry(this.brushSize - 0.5, this.brushSize + 0.5, 32);
        const material = new THREE.MeshBasicMaterial({ 
            color: 0xffff00, 
            transparent: true, 
            opacity: 0.5,
            side: THREE.DoubleSide
        });
        this.brushIndicator = new THREE.Mesh(geometry, material);
        this.brushIndicator.rotation.x = -Math.PI / 2;
        this.brushIndicator.visible = false;
        this.terrainGen.scene.add(this.brushIndicator);
    }
    
    setupEventListeners() {
        const canvas = this.terrainGen.renderer.domElement;
        
        this._onMouseMove = (e) => {
            this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
            this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
            
            if (this.active) {
                this.updateBrushPosition();
                if (this.isMouseDown) {
                    this.applyTool();
                }
            }
        };
        
        this._onMouseDown = (e) => {
            if (!this.active) return;
            if (e.button === 0) {
                this.isMouseDown = true;
                this.applyTool();
            }
        };
        
        this._onMouseUp = () => {
            this.isMouseDown = false;
        };
        
        this._onMouseLeave = () => {
            this.isMouseDown = false;
            this.brushIndicator.visible = false;
        };
        
        canvas.addEventListener('mousemove', this._onMouseMove, { passive: true });
        canvas.addEventListener('mousedown', this._onMouseDown);
        canvas.addEventListener('mouseup', this._onMouseUp);
        canvas.addEventListener('mouseleave', this._onMouseLeave);
    }
    
    updateBrushPosition() {
        this.raycaster.setFromCamera(this.mouse, this.terrainGen.camera);
        const intersects = this.raycaster.intersectObject(this.terrainGen.terrain);
        
        if (intersects.length > 0) {
            const point = intersects[0].point;
            this.brushIndicator.position.set(point.x, point.y + 0.5, point.z);
            this.brushIndicator.visible = true;
        } else {
            this.brushIndicator.visible = false;
        }
    }
    
    applyTool() {
        this.raycaster.setFromCamera(this.mouse, this.terrainGen.camera);
        const intersects = this.raycaster.intersectObject(this.terrainGen.terrain);
        
        if (intersects.length === 0) return;
        
        const point = intersects[0].point;
        const positions = this.terrainGen.terrain.geometry.attributes.position.array;
        const colors = this.terrainGen.terrain.geometry.attributes.color.array;
        
        const size = 256;
        const segments = 255;
        const halfSize = size / 2;
        
        let modified = false;
        
        for (let i = 0; i < positions.length; i += 3) {
            const vx = positions[i];
            const vz = positions[i + 1];
            
            const dx = vx - point.x;
            const dz = vz - point.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            
            if (dist < this.brushSize) {
                const influence = Math.pow(1 - dist / this.brushSize, 2);
                let height = positions[i + 2];
                
                switch (this.tool) {
                    case 'raise':
                        height += this.brushStrength * influence;
                        break;
                    case 'lower':
                        height -= this.brushStrength * influence;
                        break;
                    case 'smooth':
                        const avgHeight = this.getAverageHeight(positions, i, segments);
                        height += (avgHeight - height) * this.brushStrength * influence * 0.1;
                        break;
                    case 'flatten':
                        height += (point.y - height) * this.brushStrength * influence;
                        break;
                }
                
                positions[i + 2] = height;
                
                const color = this.terrainGen.getTerrainColor(vx, vz, height);
                colors[i] = color.r;
                colors[i + 1] = color.g;
                colors[i + 2] = color.b;
                
                modified = true;
            }
        }
        
        if (modified) {
            this.terrainGen.terrain.geometry.attributes.position.needsUpdate = true;
            this.terrainGen.terrain.geometry.attributes.color.needsUpdate = true;
            this.terrainGen.terrain.geometry.computeVertexNormals();
        }
    }
    
    getAverageHeight(positions, index, segments) {
        const cols = segments + 1;
        const row = Math.floor(index / 3 / cols);
        const col = (index / 3) % cols;
        
        let sum = 0;
        let count = 0;
        
        for (let dr = -1; dr <= 1; dr++) {
            for (let dc = -1; dc <= 1; dc++) {
                const nr = row + dr;
                const nc = col + dc;
                if (nr >= 0 && nr <= segments && nc >= 0 && nc <= segments) {
                    const ni = (nr * cols + nc) * 3;
                    sum += positions[ni + 2];
                    count++;
                }
            }
        }
        
        return sum / count;
    }
    
    setTool(tool) {
        this.tool = tool;
        const colors = {
            raise: 0x00ff00,
            lower: 0xff0000,
            smooth: 0x0000ff,
            flatten: 0xffff00,
            river: 0x0077be,
            lake: 0x00aaff,
            road: 0x8b7355
        };
        this.brushIndicator.material.color.setHex(colors[tool] || 0xffff00);
    }
    
    setBrushSize(size) {
        this.brushSize = size;
        this.brushIndicator.geometry.dispose();
        this.brushIndicator.geometry = new THREE.RingGeometry(size - 0.5, size + 0.5, 32);
    }
    
    setActive(active) {
        this.active = active;
        this.brushIndicator.visible = active;
        this.terrainGen.controls.enabled = !active;
    }
}

class FeaturePainter {
    constructor(terrainGenerator) {
        this.terrainGen = terrainGenerator;
        this.active = false;
        this.feature = 'river';
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.isDrawing = false;
        this.drawPoints = [];
        this.featureMeshes = [];
        
        this.setupEventListeners();
    }
    
    setupEventListeners() {
        const canvas = this.terrainGen.renderer.domElement;
        
        this._onMouseMove = (e) => {
            this.mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
            this.mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
        };
        
        this._onMouseDown = (e) => {
            if (!this.active) return;
            if (e.button === 0) {
                this.isDrawing = true;
                this.addPoint();
            }
        };
        
        this._onMouseUp = () => {
            if (this.isDrawing) {
                this.finishDrawing();
            }
            this.isDrawing = false;
        };
        
        canvas.addEventListener('mousemove', this._onMouseMove, { passive: true });
        canvas.addEventListener('mousedown', this._onMouseDown);
        canvas.addEventListener('mouseup', this._onMouseUp);
    }
    
    addPoint() {
        this.raycaster.setFromCamera(this.mouse, this.terrainGen.camera);
        const intersects = this.raycaster.intersectObject(this.terrainGen.terrain);
        
        if (intersects.length > 0) {
            this.drawPoints.push(intersects[0].point.clone());
        }
    }
    
    finishDrawing() {
        if (this.drawPoints.length < 2) {
            this.drawPoints = [];
            return;
        }
        
        switch (this.feature) {
            case 'river':
                this.createRiver();
                break;
            case 'lake':
                this.createLake();
                break;
            case 'road':
                this.createRoad();
                break;
        }
        
        this.drawPoints = [];
    }
    
    createRiver() {
        const curve = new THREE.CatmullRomCurve3(this.drawPoints);
        const points = curve.getPoints(100);
        
        for (let i = 0; i < points.length - 1; i++) {
            const point = points[i];
            const width = 3 + Math.random() * 2;
            
            this.carveTerrain(point, width, this.terrainGen.waterLevel - 2);
        }
        
        this.createWaterFeature(points, 0x0077be, 0.8);
    }
    
    createLake() {
        if (this.drawPoints.length < 3) return;
        
        const center = new THREE.Vector3();
        this.drawPoints.forEach(p => center.add(p));
        center.divideScalar(this.drawPoints.length);
        
        let radius = 0;
        this.drawPoints.forEach(p => {
            radius = Math.max(radius, center.distanceTo(p));
        });
        
        this.carveTerrainCircle(center, radius, this.terrainGen.waterLevel - 1);
        this.createWaterBody(center, radius, 0x00aaff, 0.7);
    }
    
    createRoad() {
        const curve = new THREE.CatmullRomCurve3(this.drawPoints);
        const points = curve.getPoints(100);
        
        const roadWidth = 4;
        const roadGeometry = new THREE.BufferGeometry();
        const vertices = [];
        const colors = [];
        
        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            
            const direction = new THREE.Vector3().subVectors(p2, p1).normalize();
            const perpendicular = new THREE.Vector3(-direction.z, 0, direction.x).multiplyScalar(roadWidth / 2);
            
            const h1 = this.getHeightAt(p1.x, p1.z);
            const h2 = this.getHeightAt(p2.x, p2.z);
            
            vertices.push(
                p1.x + perpendicular.x, h1 + 0.2, p1.z + perpendicular.z,
                p1.x - perpendicular.x, h1 + 0.2, p1.z - perpendicular.z,
                p2.x + perpendicular.x, h2 + 0.2, p2.z + perpendicular.z,
                p2.x - perpendicular.x, h2 + 0.2, p2.z - perpendicular.z
            );
            
            for (let j = 0; j < 4; j++) {
                colors.push(0.55, 0.45, 0.33);
            }
        }
        
        roadGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        roadGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        roadGeometry.computeVertexNormals();
        
        const material = new THREE.MeshPhongMaterial({
            vertexColors: true,
            side: THREE.DoubleSide
        });
        
        const road = new THREE.Mesh(roadGeometry, material);
        road.receiveShadow = true;
        this.terrainGen.scene.add(road);
        this.featureMeshes.push(road);
    }
    
    carveTerrain(point, radius, targetHeight) {
        const positions = this.terrainGen.terrain.geometry.attributes.position.array;
        const colors = this.terrainGen.terrain.geometry.attributes.color.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const vx = positions[i];
            const vz = positions[i + 1];
            
            const dx = vx - point.x;
            const dz = vz - point.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            
            if (dist < radius) {
                const influence = Math.pow(1 - dist / radius, 2);
                const currentHeight = positions[i + 2];
                positions[i + 2] = currentHeight + (targetHeight - currentHeight) * influence;
                
                const color = this.terrainGen.getTerrainColor(vx, vz, positions[i + 2]);
                colors[i] = color.r;
                colors[i + 1] = color.g;
                colors[i + 2] = color.b;
            }
        }
        
        this.terrainGen.terrain.geometry.attributes.position.needsUpdate = true;
        this.terrainGen.terrain.geometry.attributes.color.needsUpdate = true;
        this.terrainGen.terrain.geometry.computeVertexNormals();
    }
    
    carveTerrainCircle(center, radius, targetHeight) {
        const positions = this.terrainGen.terrain.geometry.attributes.position.array;
        const colors = this.terrainGen.terrain.geometry.attributes.color.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const vx = positions[i];
            const vz = positions[i + 1];
            
            const dx = vx - center.x;
            const dz = vz - center.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            
            if (dist < radius) {
                const influence = Math.pow(1 - dist / radius, 2);
                const currentHeight = positions[i + 2];
                positions[i + 2] = currentHeight + (targetHeight - currentHeight) * influence;
                
                const color = this.terrainGen.getTerrainColor(vx, vz, positions[i + 2]);
                colors[i] = color.r;
                colors[i + 1] = color.g;
                colors[i + 2] = color.b;
            }
        }
        
        this.terrainGen.terrain.geometry.attributes.position.needsUpdate = true;
        this.terrainGen.terrain.geometry.attributes.color.needsUpdate = true;
        this.terrainGen.terrain.geometry.computeVertexNormals();
    }
    
    createWaterFeature(points, color, opacity) {
        const waterGeometry = new THREE.BufferGeometry();
        const vertices = [];
        
        for (let i = 0; i < points.length - 1; i++) {
            const p1 = points[i];
            const p2 = points[i + 1];
            const width = 3;
            
            const direction = new THREE.Vector3().subVectors(p2, p1).normalize();
            const perpendicular = new THREE.Vector3(-direction.z, 0, direction.x).multiplyScalar(width / 2);
            
            vertices.push(
                p1.x + perpendicular.x, this.terrainGen.waterLevel, p1.z + perpendicular.z,
                p1.x - perpendicular.x, this.terrainGen.waterLevel, p1.z - perpendicular.z,
                p2.x + perpendicular.x, this.terrainGen.waterLevel, p2.z + perpendicular.z,
                p2.x - perpendicular.x, this.terrainGen.waterLevel, p2.z - perpendicular.z
            );
        }
        
        waterGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
        
        const material = new THREE.MeshPhongMaterial({
            color: color,
            transparent: true,
            opacity: opacity,
            shininess: 100
        });
        
        const waterFeature = new THREE.Mesh(waterGeometry, material);
        this.terrainGen.scene.add(waterFeature);
        this.featureMeshes.push(waterFeature);
    }
    
    createWaterBody(center, radius, color, opacity) {
        const geometry = new THREE.CircleGeometry(radius, 32);
        const material = new THREE.MeshPhongMaterial({
            color: color,
            transparent: true,
            opacity: opacity,
            shininess: 100
        });
        
        const waterBody = new THREE.Mesh(geometry, material);
        waterBody.rotation.x = -Math.PI / 2;
        waterBody.position.set(center.x, this.terrainGen.waterLevel, center.z);
        this.terrainGen.scene.add(waterBody);
        this.featureMeshes.push(waterBody);
    }
    
    getHeightAt(x, z) {
        const positions = this.terrainGen.terrain.geometry.attributes.position.array;
        let minDist = Infinity;
        let height = 0;
        
        for (let i = 0; i < positions.length; i += 3) {
            const dx = positions[i] - x;
            const dz = positions[i + 1] - z;
            const dist = dx * dx + dz * dz;
            
            if (dist < minDist) {
                minDist = dist;
                height = positions[i + 2];
            }
        }
        
        return height;
    }
    
    setFeature(feature) {
        this.feature = feature;
    }
    
    setActive(active) {
        this.active = active;
        this.terrainGen.controls.enabled = !active;
    }
    
    clearFeatures() {
        this.featureMeshes.forEach(mesh => {
            this.terrainGen.scene.remove(mesh);
            mesh.geometry.dispose();
            mesh.material.dispose();
        });
        this.featureMeshes = [];
    }
}

class EnvironmentSystem {
    constructor(terrainGenerator) {
        this.terrainGen = terrainGenerator;
        this.time = 0;
        this.dayDuration = 120;
        
        this.weather = 'clear';
        this.weatherIntensity = 0.5;
        
        this.vegetation = [];
        this.clouds = [];
        this.particles = null;
        
        this.init();
    }
    
    init() {
        this.setupDayNightCycle();
        this.setupClouds();
        this.setupVegetation();
    }
    
    setupDayNightCycle() {
        this.sunLight = this.terrainGen.sunLight;
        this.ambientLight = this.terrainGen.scene.children.find(
            child => child instanceof THREE.AmbientLight
        );
        
        this.moonLight = new THREE.DirectionalLight(0x6666ff, 0);
        this.moonLight.position.set(-100, 100, -50);
        this.moonLight.castShadow = true;
        this.terrainGen.scene.add(this.moonLight);
        
        this.stars = this.createStars();
    }
    
    createStars() {
        const starGeometry = new THREE.BufferGeometry();
        const starCount = 2000;
        const positions = new Float32Array(starCount * 3);
        
        for (let i = 0; i < starCount * 3; i += 3) {
            positions[i] = (Math.random() - 0.5) * 2000;
            positions[i + 1] = Math.random() * 1000 + 200;
            positions[i + 2] = (Math.random() - 0.5) * 2000;
        }
        
        starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        
        const starMaterial = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 2,
            transparent: true,
            opacity: 0
        });
        
        const stars = new THREE.Points(starGeometry, starMaterial);
        this.terrainGen.scene.add(stars);
        return stars;
    }
    
    setupClouds() {
        const cloudCount = 15;
        
        for (let i = 0; i < cloudCount; i++) {
            const cloud = this.createCloud();
            cloud.position.set(
                (Math.random() - 0.5) * 400,
                80 + Math.random() * 40,
                (Math.random() - 0.5) * 400
            );
            this.terrainGen.scene.add(cloud);
            this.clouds.push({
                mesh: cloud,
                speed: 0.5 + Math.random() * 0.5
            });
        }
    }
    
    createCloud() {
        const cloudGroup = new THREE.Group();
        const puffCount = 5 + Math.floor(Math.random() * 5);
        
        const cloudMaterial = new THREE.MeshPhongMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.8,
            flatShading: true
        });
        
        for (let i = 0; i < puffCount; i++) {
            const size = 10 + Math.random() * 15;
            const geometry = new THREE.DodecahedronGeometry(size, 0);
            const puff = new THREE.Mesh(geometry, cloudMaterial);
            
            puff.position.set(
                (Math.random() - 0.5) * 30,
                (Math.random() - 0.5) * 10,
                (Math.random() - 0.5) * 20
            );
            puff.scale.set(
                1 + Math.random() * 0.5,
                0.6 + Math.random() * 0.4,
                1 + Math.random() * 0.5
            );
            
            cloudGroup.add(puff);
        }
        
        return cloudGroup;
    }
    
    setupVegetation() {
        this.generateVegetation();
    }
    
    generateVegetation() {
        const positions = this.terrainGen.terrain.geometry.attributes.position.array;
        const treeCount = 100;
        const grassCount = 500;
        
        for (let i = 0; i < treeCount; i++) {
            const idx = Math.floor(Math.random() * (positions.length / 3)) * 3;
            const x = positions[idx];
            const z = positions[idx + 1];
            const y = positions[idx + 2];
            
            if (y > this.terrainGen.waterLevel + 2 && y < this.terrainGen.heightScale * 0.5) {
                const tree = this.createTree();
                tree.position.set(x, y, z);
                
                const scale = 0.8 + Math.random() * 0.6;
                tree.scale.set(scale, scale, scale);
                
                this.terrainGen.scene.add(tree);
                this.vegetation.push(tree);
            }
        }
        
        this.grassInstances = this.createGrassInstances(positions, grassCount);
    }
    
    createTree() {
        const treeGroup = new THREE.Group();
        
        const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.8, 4, 6);
        const trunkMaterial = new THREE.MeshPhongMaterial({ color: 0x4a3728 });
        const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
        trunk.position.y = 2;
        trunk.castShadow = true;
        treeGroup.add(trunk);
        
        const leavesGeometry = new THREE.ConeGeometry(4, 8, 8);
        const leavesMaterial = new THREE.MeshPhongMaterial({ color: 0x2d5016 });
        const leaves = new THREE.Mesh(leavesGeometry, leavesMaterial);
        leaves.position.y = 7;
        leaves.castShadow = true;
        treeGroup.add(leaves);
        
        const leaves2 = new THREE.Mesh(
            new THREE.ConeGeometry(3, 6, 8),
            leavesMaterial
        );
        leaves2.position.y = 10;
        leaves2.castShadow = true;
        treeGroup.add(leaves2);
        
        return treeGroup;
    }
    
    createGrassInstances(positions, count) {
        const grassGeometry = new THREE.PlaneGeometry(1, 2);
        grassGeometry.translate(0, 1, 0);
        
        const grassMaterial = new THREE.MeshPhongMaterial({
            color: 0x4a7c2a,
            side: THREE.DoubleSide,
            transparent: true
        });
        
        const grassMesh = new THREE.InstancedMesh(grassGeometry, grassMaterial, count);
        const dummy = new THREE.Object3D();
        
        let instanceIdx = 0;
        for (let i = 0; i < count; i++) {
            const idx = Math.floor(Math.random() * (positions.length / 3)) * 3;
            const x = positions[idx];
            const z = positions[idx + 1];
            const y = positions[idx + 2];
            
            if (y > this.terrainGen.waterLevel && y < this.terrainGen.heightScale * 0.4) {
                dummy.position.set(x, y, z);
                dummy.rotation.y = Math.random() * Math.PI;
                const scale = 0.5 + Math.random() * 0.8;
                dummy.scale.set(scale, scale, scale);
                dummy.updateMatrix();
                grassMesh.setMatrixAt(instanceIdx++, dummy.matrix);
            }
        }
        
        grassMesh.instanceMatrix.needsUpdate = true;
        grassMesh.receiveShadow = true;
        this.terrainGen.scene.add(grassMesh);
        
        return grassMesh;
    }
    
    setWeather(weather) {
        this.weather = weather;
        
        if (this.particles) {
            this.terrainGen.scene.remove(this.particles);
            this.particles = null;
        }
        
        switch (weather) {
            case 'rain':
                this.createRain();
                this.setFog(0x555555, 0.008);
                break;
            case 'snow':
                this.createSnow();
                this.setFog(0xcccccc, 0.01);
                break;
            case 'fog':
                this.setFog(0xcccccc, 0.02);
                break;
            default:
                this.setFog(0xcccccc, 0);
        }
    }
    
    createRain() {
        const particleCount = 5000;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const velocities = new Float32Array(particleCount);
        
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 400;
            positions[i * 3 + 1] = Math.random() * 200 + 50;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 400;
            velocities[i] = 2 + Math.random() * 2;
        }
        
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        
        const material = new THREE.PointsMaterial({
            color: 0x888888,
            size: 0.5,
            transparent: true,
            opacity: 0.6
        });
        
        this.particles = new THREE.Points(geometry, material);
        this.particles.userData = { velocities, type: 'rain' };
        this.terrainGen.scene.add(this.particles);
    }
    
    createSnow() {
        const particleCount = 3000;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const velocities = new Float32Array(particleCount);
        
        for (let i = 0; i < particleCount; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 400;
            positions[i * 3 + 1] = Math.random() * 200 + 50;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 400;
            velocities[i] = 0.5 + Math.random() * 0.5;
        }
        
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        
        const material = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 2,
            transparent: true,
            opacity: 0.8
        });
        
        this.particles = new THREE.Points(geometry, material);
        this.particles.userData = { velocities, type: 'snow' };
        this.terrainGen.scene.add(this.particles);
    }
    
    setFog(color, density) {
        if (density > 0) {
            this.terrainGen.scene.fog = new THREE.FogExp2(color, density);
        } else {
            this.terrainGen.scene.fog = null;
        }
    }
    
    update(deltaTime) {
        this.time += deltaTime;
        
        this.updateDayNightCycle();
        this.updateClouds(deltaTime);
        this.updateWeather(deltaTime);
    }
    
    updateDayNightCycle() {
        const dayProgress = (this.time % this.dayDuration) / this.dayDuration;
        const sunAngle = dayProgress * Math.PI * 2;
        
        const sunX = Math.cos(sunAngle) * 150;
        const sunY = Math.sin(sunAngle) * 150;
        
        this.sunLight.position.set(sunX, sunY, 50);
        
        const isDay = sunY > 0;
        const dayIntensity = Math.max(0, Math.sin(sunAngle));
        const nightIntensity = Math.max(0, -Math.sin(sunAngle)) * 0.3;
        
        this.sunLight.intensity = dayIntensity;
        this.moonLight.intensity = nightIntensity;
        this.ambientLight.intensity = 0.2 + dayIntensity * 0.3;
        
        this.stars.material.opacity = nightIntensity * 2;
        
        const skyColor = new THREE.Color();
        if (dayProgress < 0.2 || dayProgress > 0.8) {
            skyColor.setHSL(0.6, 0.3, 0.05 + dayIntensity * 0.1);
        } else if (dayProgress < 0.25 || dayProgress > 0.75) {
            skyColor.setHSL(0.08, 0.8, 0.5);
        } else {
            skyColor.setHSL(0.55, 0.6, 0.6);
        }
        
        if (this.terrainGen.sky) {
            this.terrainGen.sky.material.uniforms.topColor.value = skyColor;
        }
    }
    
    updateClouds(deltaTime) {
        this.clouds.forEach(cloud => {
            cloud.mesh.position.x += cloud.speed * deltaTime;
            
            if (cloud.mesh.position.x > 200) {
                cloud.mesh.position.x = -200;
            }
        });
    }
    
    updateWeather(deltaTime) {
        if (!this.particles) return;
        
        const positions = this.particles.geometry.attributes.position.array;
        const velocities = this.particles.userData.velocities;
        const type = this.particles.userData.type;
        
        for (let i = 0; i < velocities.length; i++) {
            positions[i * 3 + 1] -= velocities[i] * deltaTime * 10;
            
            if (type === 'snow') {
                positions[i * 3] += Math.sin(this.time + i) * deltaTime;
                positions[i * 3 + 2] += Math.cos(this.time + i) * deltaTime;
            }
            
            if (positions[i * 3 + 1] < 0) {
                positions[i * 3 + 1] = 200;
                positions[i * 3] = (Math.random() - 0.5) * 400;
                positions[i * 3 + 2] = (Math.random() - 0.5) * 400;
            }
        }
        
        this.particles.geometry.attributes.position.needsUpdate = true;
    }
    
    regenerateVegetation() {
        this.vegetation.forEach(tree => {
            this.terrainGen.scene.remove(tree);
        });
        this.vegetation = [];
        
        if (this.grassInstances) {
            this.terrainGen.scene.remove(this.grassInstances);
        }
        
        this.generateVegetation();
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
        this.featurePainter = new FeaturePainter(this);
        this.environment = new EnvironmentSystem(this);
        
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
        
        if (this.environment) {
            this.environment.regenerateVegetation();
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
        
        document.getElementById('editorModeBtn')?.addEventListener('click', (e) => {
            const isActive = !this.editor.active;
            this.editor.setActive(isActive);
            this.featurePainter.setActive(false);
            e.target.classList.toggle('active', isActive);
            document.getElementById('featureModeBtn')?.classList.remove('active');
        });
        
        document.getElementById('featureModeBtn')?.addEventListener('click', (e) => {
            const isActive = !this.featurePainter.active;
            this.featurePainter.setActive(isActive);
            this.editor.setActive(false);
            e.target.classList.toggle('active', isActive);
            document.getElementById('editorModeBtn')?.classList.remove('active');
        });
        
        document.querySelectorAll('.tool-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const tool = e.target.dataset.tool;
                if (tool) {
                    this.editor.setTool(tool);
                    document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
                    e.target.classList.add('active');
                }
            });
        });
        
        document.querySelectorAll('.feature-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const feature = e.target.dataset.feature;
                if (feature) {
                    this.featurePainter.setFeature(feature);
                    document.querySelectorAll('.feature-btn').forEach(b => b.classList.remove('active'));
                    e.target.classList.add('active');
                }
            });
        });
        
        document.getElementById('brushSize')?.addEventListener('input', (e) => {
            const value = parseFloat(e.target.value);
            this.editor.setBrushSize(value);
            const valueDisplay = document.getElementById('brushSizeValue');
            if (valueDisplay) {
                valueDisplay.textContent = value;
            }
        });
        
        document.getElementById('weather')?.addEventListener('change', (e) => {
            this.environment.setWeather(e.target.value);
        });
        
        document.getElementById('clearFeaturesBtn')?.addEventListener('click', () => {
            this.featurePainter.clearFeatures();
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
        const time = this.clock.getElapsedTime();
        
        this.water.position.y = this.waterLevel + Math.sin(time * 0.5) * 0.2;
        
        this.environment.update(deltaTime);
        
        this.updateFlyMode();
        this.controls.update();
        this.updateInfo();
        this.updateFPS();
        
        this.renderer.render(this.scene, this.camera);
    }
}

new TerrainGenerator();
