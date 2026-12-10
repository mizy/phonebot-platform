(function() {
	//#region src/renderer/geometry/cadEdges.ts
	/** @entry Group tessellated boundary segments that connect the same pair of CAD faces. */
	function buildCadEdges({ positions, indices, faces }) {
		if (faces.length === 0) return null;
		const vertexCount = indices?.length ?? positions.length / 3;
		let end = 0;
		for (const face of faces) {
			if (face.start !== end) return null;
			end += face.count;
		}
		if (end !== vertexCount) return null;
		const positionCount = positions.length / 3;
		if (positionCount >= 2 ** 26) return null;
		const boundaries = /* @__PURE__ */ new Map();
		const welded = /* @__PURE__ */ new Map();
		const vertexIds = new Uint32Array(positionCount);
		const vertexId = (vertex) => {
			const cached = vertexIds[vertex];
			if (cached > 0) return cached;
			const start = vertex * 3;
			const key = `${Math.round(positions[start] * 1e4)},${Math.round(positions[start + 1] * 1e4)},${Math.round(positions[start + 2] * 1e4)}`;
			let id = welded.get(key);
			if (id === void 0) welded.set(key, id = welded.size + 1);
			vertexIds[vertex] = id;
			return id;
		};
		const stride = positionCount + 1;
		let consistent = true;
		function toggleBoundary(local, a, b, first, second, face) {
			const pair = a < b ? a * stride + b : b * stride + a;
			const previous = local.get(pair);
			if (previous) {
				if (previous.a === a) consistent = false;
				local.delete(pair);
			} else local.set(pair, {
				a,
				b,
				first,
				second,
				faces: [face]
			});
		}
		for (const [face, { start, count }] of faces.entries()) {
			const local = /* @__PURE__ */ new Map();
			for (let offset = start; offset < start + count; offset += 3) {
				const x = indices?.[offset] ?? offset;
				const y = indices?.[offset + 1] ?? offset + 1;
				const z = indices?.[offset + 2] ?? offset + 2;
				const a = vertexId(x), b = vertexId(y), c = vertexId(z);
				if (a === b || b === c || c === a) continue;
				toggleBoundary(local, a, b, x, y, face);
				toggleBoundary(local, b, c, y, z, face);
				toggleBoundary(local, c, a, z, x, face);
			}
			for (const [pair, boundary] of local) {
				const previous = boundaries.get(pair);
				if (previous === void 0) boundaries.set(pair, boundary);
				else {
					if (previous.a === boundary.a) consistent = false;
					previous.faces.push(face);
				}
			}
		}
		const byFaces = /* @__PURE__ */ new Map();
		for (const boundary of boundaries.values()) {
			if (boundary.faces.length !== 2) consistent = false;
			const facePair = boundary.faces.join(",");
			let byVertex = byFaces.get(facePair);
			if (byVertex === void 0) byFaces.set(facePair, byVertex = /* @__PURE__ */ new Map());
			for (const vertex of [boundary.a, boundary.b]) {
				const neighbors = byVertex.get(vertex);
				if (neighbors === void 0) byVertex.set(vertex, [boundary]);
				else neighbors.push(boundary);
			}
		}
		const packed = new Float32Array(boundaries.size * 6);
		const groupBySegment = new Uint32Array(boundaries.size);
		const starts = [0];
		let segment = 0;
		const visited = /* @__PURE__ */ new Set();
		for (const byVertex of byFaces.values()) {
			const joints = /* @__PURE__ */ new Set();
			for (const [vertex, adjacent] of byVertex) if (adjacent.length !== 2 || makesCorner(positions, vertex, adjacent[0], adjacent[1])) joints.add(vertex);
			function walk(first, start) {
				let current = first;
				let from = start;
				while (current !== void 0 && !visited.has(current)) {
					visited.add(current);
					packed.set(positions.subarray(current.first * 3, current.first * 3 + 3), segment * 6);
					packed.set(positions.subarray(current.second * 3, current.second * 3 + 3), segment * 6 + 3);
					groupBySegment[segment++] = starts.length - 1;
					from = current.a === from ? current.b : current.a;
					const next = byVertex.get(from);
					current = joints.has(from) ? void 0 : next[0] === current ? next[1] : next[0];
				}
				starts.push(segment);
			}
			for (const [vertex, adjacent] of byVertex) {
				if (!joints.has(vertex)) continue;
				for (const boundary of adjacent) if (!visited.has(boundary)) walk(boundary, vertex);
			}
			for (const [vertex, adjacent] of byVertex) for (const boundary of adjacent) if (!visited.has(boundary)) walk(boundary, vertex);
		}
		const closedOutward = consistent && signedVolume(positions, indices, vertexCount) > 0;
		return {
			positions: packed,
			groups: {
				starts: Uint32Array.from(starts),
				groupBySegment
			},
			closedOutward
		};
	}
	function signedVolume(positions, indices, count) {
		const ox = positions[0], oy = positions[1], oz = positions[2];
		let volume = 0;
		for (let i = 0; i < count; i += 3) {
			const a = (indices?.[i] ?? i) * 3;
			const b = (indices?.[i + 1] ?? i + 1) * 3;
			const c = (indices?.[i + 2] ?? i + 2) * 3;
			const bx = positions[b] - ox, by = positions[b + 1] - oy, bz = positions[b + 2] - oz;
			const cx = positions[c] - ox, cy = positions[c + 1] - oy, cz = positions[c + 2] - oz;
			volume += (positions[a] - ox) * (by * cz - bz * cy) + (positions[a + 1] - oy) * (bz * cx - bx * cz) + (positions[a + 2] - oz) * (bx * cy - by * cx);
		}
		return volume;
	}
	/** A sharp turn between segments on the same face boundary still marks a corner. */
	function makesCorner(positions, vertex, a, b) {
		const direction = (edge) => {
			const from = (edge.a === vertex ? edge.first : edge.second) * 3;
			const to = (edge.a === vertex ? edge.second : edge.first) * 3;
			return [
				positions[to] - positions[from],
				positions[to + 1] - positions[from + 1],
				positions[to + 2] - positions[from + 2]
			];
		};
		const [ax, ay, az] = direction(a);
		const [bx, by, bz] = direction(b);
		return ax * bx + ay * by + az * bz > -.64 * Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz);
	}
	//#endregion
	//#region src/renderer/geometry/edges.worker.ts
	/** @entry Extract only boundaries supported by the source CAD face ranges. */
	self.onmessage = (event) => {
		try {
			const result = buildCadEdges(event.data) ?? {
				positions: /* @__PURE__ */ new Float32Array(),
				groups: null,
				closedOutward: false
			};
			const transfer = [result.positions.buffer];
			if (result.groups !== null) transfer.push(result.groups.starts.buffer, result.groups.groupBySegment.buffer);
			self.postMessage({
				ok: true,
				...result
			}, { transfer });
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			self.postMessage({
				ok: false,
				message
			});
		}
	};
	//#endregion
})();

