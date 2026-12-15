/**
 * V4 纯代码程序化 HDR PMREM 棚拍级环境反射贴图生成器（ProceduralEnv）
 * - 100% 零外部 HDRI / 零图片 / 零 Math.random()
 * - 布局：冷银天光顶棚 + H-β 冰青侧柔光箱 + 熔金背光反差条 + 深黑曜石负补光吸光槽
 * - 注入 rootScene.environment 与 ctx.envMap，赋予拉丝金属、骨瓷、黑曜玻璃、月岩与 CNC 铝材真实 IMAX 高光层次！
 */

import * as THREE from 'three';

function createSoftbox(width, height, colorHex, intensity, pos, target) {
  const geo = new THREE.PlaneGeometry(width, height);
  const c = new THREE.Color(colorHex).multiplyScalar(intensity);
  const mat = new THREE.MeshBasicMaterial({
    color: c,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.lookAt(target[0], target[1], target[2]);
  return { mesh, geo, mat };
}

function createStudioRing(radius, tube, colorHex, intensity, pos, rot) {
  const geo = new THREE.TorusGeometry(radius, tube, 16, 72);
  const c = new THREE.Color(colorHex).multiplyScalar(intensity);
  const mat = new THREE.MeshBasicMaterial({
    color: c,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  return { mesh, geo, mat };
}

export function createProceduralStudioEnv(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#03050A');

  const disposables = [];
  const track = (obj) => {
    envScene.add(obj.mesh);
    disposables.push(obj.geo, obj.mat);
  };

  // 1. 深空与冷银渐变穹顶球（内面渲染，赋予金属柔和深邃负空间与冷天光梯度）
  const domeGeo = new THREE.SphereGeometry(28, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      void main() {
        float y = vDir.y * 0.5 + 0.5;
        vec3 floorCol = vec3(0.012, 0.018, 0.032); // 深曜吸光槽底
        vec3 horizonCol = vec3(0.035, 0.052, 0.088);
        vec3 skyCol = vec3(0.32, 0.42, 0.58);       // 冷银摄影棚天光
        vec3 col = mix(floorCol, horizonCol, smoothstep(0.0, 0.52, y));
        col = mix(col, skyCol, smoothstep(0.58, 0.96, y));
        // 细腻双道反射暗带增强拉丝金属倒角切片感
        float trough = 1.0 - 0.55 * exp(-pow((vDir.y - 0.12) * 8.0, 2.0));
        gl_FragColor = vec4(col * trough, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeGeo, domeMat);

  // 2. 冷银主顶棚柔光箱（IMAX 洁净室主高光）
  track(createSoftbox(14, 6.5, '#E4EEFF', 3.4, [0, 14, 2], [0, 0, 0]));
  track(createSoftbox(8, 2.4, '#FFFFFF', 5.2, [-2.5, 13.5, 5.5], [0, 0, 0]));

  // 3. 左侧 H-β 冰青狭缝侧柔光箱（勾勒钛金属与水晶边缘冷刃！）
  track(createSoftbox(2.8, 12.5, '#29EEFF', 4.6, [-15, 2.5, 4], [0, 0, 0]));
  track(createSoftbox(1.4, 9.0, '#6B8CFF', 2.8, [-11, -2.5, -10], [0, 0, 0]));

  // 4. 右后方暖金背光反差条（冷暖金属分离与骨瓷釉面金边！）
  track(createSoftbox(3.2, 10.5, '#FFD07A', 4.8, [14.5, 3.2, -5.5], [0, 0, 0]));
  track(createSoftbox(9.0, 1.8, '#FFE9BD', 2.8, [8.0, 6.8, 10.0], [0, 0, 0]));

  // 5. 微妙顶部光环（增强 CNC 同心车削金属环与机械光圈虹膜弧形高光！）
  track(createStudioRing(10.2, 0.28, '#DCEBFF', 2.6, [0, 8.5, 0], [Math.PI * 0.5, 0, 0]));

  // 6. 极低强度绯红微反光条（点缀黑曜与暗钛背光口袋，绝不抢戏）
  track(createSoftbox(2.2, 8.0, '#FF234D', 1.9, [6.5, -6.0, -13.0], [0, 0, 0]));

  const rt = pmrem.fromScene(envScene, 0.032);
  pmrem.dispose();
  for (const d of disposables) {
    try { d.dispose?.(); } catch {}
  }

  return {
    envMap: rt.texture,
    renderTarget: rt,
    dispose() {
      try { rt.dispose(); } catch {}
    },
  };
}
