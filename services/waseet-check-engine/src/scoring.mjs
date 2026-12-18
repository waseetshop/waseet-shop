import { checkConfig } from "./config.mjs";

export function calculateScores(checks, psi) {
  const categories = ["performance", "mobile", "seo", "security", "ux", "cta", "contact"];
  const scores = {};
  for (const category of categories) {
    if (category === "performance" && psi?.performanceScore != null) {
      scores[category] = Math.round(psi.performanceScore);
      continue;
    }
    const items = checks.filter((item) => item.category === category);
    const earned = items.reduce((sum, item) => sum + Number(item.score || 0), 0);
    const maximum = items.reduce((sum, item) => sum + Number(item.max_score || 0), 0);
    scores[category] = maximum ? Math.round((earned / maximum) * 100) : 0;
  }
  const overall = Math.round(Object.entries(checkConfig.weights).reduce((sum, [category, weight]) => sum + scores[category] * weight / 100, 0));
  return { ...scores, overall };
}
