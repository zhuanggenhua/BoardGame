import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { getLocalAssetPath, loadAssetFromCandidates } from '../../../core/AssetLoader';

export const manorModelPath = (id: string) => `betrayal/models/${id}.glb`;

// Keep the main viewport and the cutaway on the same asset candidates.
// Each caller owns its instance and can release its own scene independently.
export function loadManorModel(id: string, cancelled: () => boolean) {
    const modelLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const path = manorModelPath(id);
    const attempted = new Set<string>();
    return loadAssetFromCandidates(path, url => {
        attempted.add(url);
        return modelLoader.loadAsync(url);
    }).catch(error => {
        if (!import.meta.env.DEV || cancelled()) throw error;
        const local = getLocalAssetPath(path);
        if (!local.startsWith('/assets/') || attempted.has(local)) throw error;
        return modelLoader.loadAsync(local);
    });
}
