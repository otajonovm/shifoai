export function InfoCard(props: { id: string; title: string; body: string }) {
  return (
    <article id={props.id} className="shifo-card">
      <h2>{props.title}</h2>
      <p>{props.body}</p>
    </article>
  );
}
