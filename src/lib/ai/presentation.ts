// These checks catch observed formatting failures, not unsupported factual claims.
export function answerPresentation(text: string) {
  const prose=text.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g,"").replace(/`[^`\n]*`/g,"").trim();
  return {
    noDanglingMetadata:!/(?:["']?(?:sources?|citations?|answer)["']?\s*:\s*[\[{]\s*)$/i.test(prose),
    citationSpacing:!/\[S[1-9][0-9]?\][a-z0-9]/i.test(prose),
  };
}
