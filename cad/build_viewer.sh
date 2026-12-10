#!/usr/bin/env bash
# Usage: bash cad/build_viewer.sh /path/to/mz-3d-viewer [/path/to/esbuild] [revision]
set -euo pipefail
src="$(cd "$1" && pwd)"
esbuild="${2:-esbuild}"
root="$(cd "$(dirname "$0")/.." && pwd)"
dest="$root/console/vendor"
rev="$(git -C "$src" rev-parse "${3:-HEAD}^{commit}")"
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
mkdir -p "$dest/assets"
git -C "$src" archive "$rev" | tar -xf - -C "$temp"
ln -s "$src/node_modules" "$temp/node_modules"
cd "$temp"
node node_modules/vite/bin/vite.js build --config vite.lib.config.ts
cat > phonebot-viewer.mjs <<'JS'
export { createModelViewer } from './dist-lib/index.js';
export { Group, Mesh, BufferGeometry, BufferAttribute, MeshStandardMaterial, Vector3 } from 'three/webgpu';
export { createNavCube } from './src/ui/navCube';
export { createContextMenu } from './src/ui/contextMenu';
export { createRegionSelection } from './src/ui/regionSelection';
export { bindCanvasClick } from './src/interaction/picking/canvasSelection';
JS
"$esbuild" phonebot-viewer.mjs --bundle --minify --format=esm --target=chrome115 --legal-comments=eof --outfile="$dest/mz-3d-viewer.mjs"
for f in dist-lib/assets/*.worker-*.js; do
  sed '/^\/\/# sourceMappingURL=/d' "$f" > "$dest/assets/${f##*/}"
done
cp LICENSE "$dest/LICENSE.mz-3d-viewer.txt"
cp node_modules/three/LICENSE "$dest/LICENSE.three.txt"
printf 'mz-3d-viewer: https://github.com/mizy/mz-3d-viewer/tree/%s\n' "$rev" > "$dest/viewer-source.txt"
