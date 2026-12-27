/** Three dots while something loads. The same everywhere, so waiting never looks like a broken page. */
export function Dots() {
  return <div className="a-dots" role="status" aria-label="Loading"><i /><i /><i /></div>;
}
