import { useCallback, useRef, useState } from 'react';
import { createGeometryOwner } from '../domain/geometryOwnership';

// No useEffect evaluation: preparatory owners publish but remain computationally
// dormant until a future consumer explicitly requests evaluate().
export function useGeometryOwnership(context) {
  const ownerRef = useRef(null);
  if (!ownerRef.current) ownerRef.current = createGeometryOwner(context);
  const [snapshot, setSnapshot] = useState(null);
  const publish = useCallback((design, configuration) => {
    const previous = ownerRef.current.getSnapshot();
    const next = ownerRef.current.publish(design, configuration);
    if (previous !== next) setSnapshot(next);
    return next;
  }, []);
  const reset = useCallback(() => { ownerRef.current.reset(); setSnapshot(null); }, []);
  const evaluate = useCallback(() => ownerRef.current.evaluate(), []);
  return { snapshot, publish, reset, evaluate };
}
