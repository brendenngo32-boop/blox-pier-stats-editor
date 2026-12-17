// Studio and Three both use right-handed coordinates. Retain Studio's full
// rotation matrix instead of converting through rounded Euler angles.
const box = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
const wedge = [box[0],box[1],box[4],box[5],box[7],box[6]];
const indices = {
  Part: [0,3,2,0,2,1,4,5,6,4,6,7,0,1,5,0,5,4,3,7,6,3,6,2,0,4,7,0,7,3,1,2,6,1,6,5],
  WedgePart: [0,1,3,0,3,2,2,3,5,2,5,4,0,4,5,0,5,1,0,2,4,1,5,3],
};

export function triangles(parts) {
  const positions = [], colors = [];
  for (const {shape, size, frame, color, mesh} of parts) {
    const vertices = mesh?.vertices ?? (shape === 'Part' ? box : wedge);
    const faces = mesh?.indices ?? indices[shape];
    const [x,y,z,a,b,c,d,e,f,g,h,i] = frame;
    const world = vertices.map(([u,v,w]) => {
      u *= size[0]/2; v *= size[1]/2; w *= size[2]/2;
      return [x+a*u+b*v+c*w,y+d*u+e*v+f*w,z+g*u+h*v+i*w];
    });
    for (let k=0; k<faces.length; k+=3) {
      positions.push(...world[faces[k]], ...world[faces[k+1]], ...world[faces[k+2]]);
      colors.push(mesh?.colors?.[k/3] ?? color);
    }
  }
  return {positions, colors};
}
