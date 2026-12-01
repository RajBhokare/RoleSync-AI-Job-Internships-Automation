const EXCLUDED_NON_TECH_PATTERNS =
  /\b(patient safety|hospital|nursing|pharmacist|clinical|medical officer|civil engineer|structural engineer|mechanical engineer|hvac|electrical site|sales executive|institutional sales|inside sales|field sales|telecaller|business development|bdr|sdr\b|logistics|warehouse|supply chain|fleet|hospitality|hotel|chef|housekeeping|delivery partner|customer support|customer service|call center|content writer|copywriter|social media|influencer|video editor|hr intern|human resources|talent acquisition|recruiter|accountant|chartered accountant|taxation|audit|legal counsel|marketing|seo specialist|brand ambassador)\b/i;

const POSITIVE_TECH_PATTERNS =
  /\b(software|developer|engineer(ing)?|sde\b|swe\b|frontend|front-end|front end|backend|back-end|back end|full[- ]?stack|web dev|web application|mobile app|android|ios|flutter|react|angular|vue|node\.?js|typescript|javascript|python|java\b|golang|rust|c\+\+|devops|sre\b|site reliability|cloud|aws|kubernetes|docker|cybersecurity|security engineer|qa\b|sdet|automation test|data scien|data analyst|data engineer|machine learning|deep learning|artificial intelligence|\bai\b|\bml\b|\bllm|nlp\b|computer science|ui\/ux|product designer|ux designer|system design|database|postgres|sql)\b/i;

export function isTechRelevantListing(params: {
  title: string;
  description?: string;
  skills?: string[];
  categories?: string[];
  userTargetDomains?: string[];
}): boolean {
  const title = (params.title || '').trim();
  const skillsStr = (params.skills || []).join(' ');
  const categoriesStr = (params.categories || []).join(' ');
  const combined = `${title} ${skillsStr} ${categoriesStr} ${(params.description || '').slice(0, 350)}`;

  // Allow explicit match against user's configured custom target domains
  if (params.userTargetDomains && params.userTargetDomains.length > 0) {
    const titleLower = title.toLowerCase();
    for (const domain of params.userTargetDomains) {
      const clean = domain.trim().toLowerCase();
      if (clean.length > 2 && titleLower.includes(clean)) {
        return true;
      }
    }
  }

  const titleHasTech = POSITIVE_TECH_PATTERNS.test(title);
  if (EXCLUDED_NON_TECH_PATTERNS.test(title) && !titleHasTech) {
    return false;
  }

  return titleHasTech || POSITIVE_TECH_PATTERNS.test(`${skillsStr} ${categoriesStr}`);
}
