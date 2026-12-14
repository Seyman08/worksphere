/**
 * Built-in skill suggestions for the skill picker. Users can still add any
 * skill that isn't listed; those join the shared `skills` table.
 */
export type SkillCategory = "technical" | "tool" | "soft" | "industry" | "language";
export type CatalogueSkill = { name: string; category: SkillCategory; group: string };

const RAW: Record<string, { category: SkillCategory; skills: string }> = {
  "Software development": {
    category: "technical",
    skills:
      "JavaScript|TypeScript|Python|Java|C#|C++|C|Go|Rust|PHP|Ruby|Kotlin|Swift|Dart|Scala|R|SQL|HTML|CSS|Sass|React|Next.js|Vue.js|Nuxt|Angular|Svelte|Node.js|Express.js|NestJS|Django|Flask|FastAPI|Spring Boot|.NET|ASP.NET|Laravel|Ruby on Rails|Flutter|React Native|iOS development|Android development|REST APIs|GraphQL|Microservices|System design|Object-oriented programming|Functional programming|Test-driven development|Unit testing|Jest|Cypress|Playwright|Selenium|Web accessibility|Responsive design|Progressive web apps|WordPress development|Shopify development|Webflow|WooCommerce|Tailwind CSS|Bootstrap|Redux|Web performance|Browser extensions|Game development|Unity|Unreal Engine|Embedded systems|Blockchain|Solidity",
  },
  "Data & AI": {
    category: "technical",
    skills:
      "Data analysis|Data visualisation|Data engineering|Data modelling|Machine learning|Deep learning|Natural language processing|Computer vision|Prompt engineering|LLM applications|Statistics|A/B testing|ETL|Data warehousing|Big data|Pandas|NumPy|scikit-learn|TensorFlow|PyTorch|Apache Spark|Airflow|dbt|Snowflake|BigQuery|Power BI|Tableau|Looker Studio|Excel modelling|Predictive modelling|Business intelligence",
  },
  "Cloud, DevOps & security": {
    category: "technical",
    skills:
      "AWS|Microsoft Azure|Google Cloud|Docker|Kubernetes|Terraform|CI/CD|GitHub Actions|Linux|Bash scripting|Computer networking|Site reliability engineering|Monitoring and logging|Cybersecurity|Penetration testing|Security operations|Identity and access management|Cloud architecture|Serverless|PostgreSQL|MySQL|MongoDB|Redis|Supabase|Firebase|Database administration|IT support|Technical support|Help desk|Active Directory|Microsoft 365 administration",
  },
  "Design & creative": {
    category: "technical",
    skills:
      "UI design|UX design|User research|Usability testing|Wireframing|Prototyping|Interaction design|Design systems|Graphic design|Brand identity|Logo design|Typography|Illustration|Motion graphics|Animation|3D modelling|Video editing|Videography|Photography|Photo editing|Colour grading|Sound design|Music production|Podcast production|Art direction|Creative direction|Packaging design|Print design|Fashion design|Interior design|Product design|Presentation design|Infographic design",
  },
  "Marketing & content": {
    category: "technical",
    skills:
      "Digital marketing|Social media marketing|Social media management|Content marketing|Content creation|Content strategy|Copywriting|Copy editing|Proofreading|Blogging|Technical writing|Search engine optimisation (SEO)|Search engine marketing (SEM)|Pay-per-click advertising|Google Ads|Meta Ads|TikTok Ads|LinkedIn Ads|Email marketing|Marketing automation|Influencer marketing|Affiliate marketing|Brand strategy|Brand management|Campaign management|Campaign strategy|Market research|Consumer insights|Marketing analytics|Conversion rate optimisation|Growth marketing|Product marketing|Public relations|Community management|Event marketing|Storytelling|Scriptwriting|UGC creation|E-commerce marketing|Customer journey mapping|Media planning",
  },
  "Business, sales & operations": {
    category: "industry",
    skills:
      "Project management|Programme management|Product management|Agile|Scrum|Kanban|Business analysis|Business development|Strategic planning|Operations management|Process improvement|Lean Six Sigma|Supply chain management|Logistics|Procurement|Inventory management|Sales|B2B sales|Account management|Lead generation|Cold calling|CRM management|Customer success|Customer service|Client relationship management|Negotiation|Stakeholder management|Change management|Risk management|Vendor management|Contract management|Entrepreneurship|Start-up operations|Consulting|Administration|Executive assistance|Office management|Data entry|Virtual assistance|Event planning|Recruitment|Talent acquisition|Human resources|Payroll|Learning and development|Employee relations",
  },
  "Finance & legal": {
    category: "industry",
    skills:
      "Accounting|Bookkeeping|Financial analysis|Financial modelling|Budgeting|Forecasting|Auditing|Taxation|Accounts payable|Accounts receivable|Credit control|Corporate finance|Investment analysis|Banking|Fintech|Insurance|Compliance|Anti-money laundering (AML)|Know your customer (KYC)|Legal research|Contract drafting|Corporate law|Employment law|Intellectual property|Data protection (GDPR)|Paralegal work",
  },
  "Healthcare, education & social care": {
    category: "industry",
    skills:
      "Patient care|Nursing|First aid|CPR|Healthcare administration|Medical terminology|Pharmacy|Mental health support|Care work|Safeguarding|Social work|Counselling|Teaching|Tutoring|Curriculum development|Lesson planning|Classroom management|Special educational needs (SEN)|E-learning design|Coaching|Mentoring|Childcare|Youth work",
  },
  "Hospitality, retail & events": {
    category: "industry",
    skills:
      "Bartending|Mixology|Barista|Food service|Waiting staff|Front of house|Food hygiene|Cooking|Kitchen management|Housekeeping|Hotel reception|Hospitality management|Retail sales|Visual merchandising|Cash handling|Stock control|Event management|Event stewarding|Crowd management|Security|Door supervision|Customer experience|Tour guiding|Travel planning|Hairdressing|Braiding|Makeup artistry|Beauty therapy|Nail technology|Fitness instruction|Personal training",
  },
  "Engineering, trades & logistics": {
    category: "industry",
    skills:
      "Mechanical engineering|Electrical engineering|Civil engineering|Structural engineering|Chemical engineering|Manufacturing|Quality assurance|Quality control|Health and safety|AutoCAD|SolidWorks|Revit|CAD drafting|Surveying|Construction management|Electrical installation|Plumbing|Carpentry|Welding|HVAC|Facilities management|Warehouse operations|Forklift operation|Delivery driving|Fleet management|Renewable energy|Agriculture",
  },
  Tools: {
    category: "tool",
    skills:
      "Microsoft Excel|Microsoft Word|Microsoft PowerPoint|Microsoft Teams|Outlook|Google Workspace|Google Sheets|Google Analytics|Google Tag Manager|Google Search Console|Canva|Figma|Adobe Photoshop|Adobe Illustrator|Adobe InDesign|Adobe Premiere Pro|Adobe After Effects|Adobe Lightroom|Final Cut Pro|DaVinci Resolve|CapCut|Notion|Trello|Asana|Jira|Confluence|Monday.com|ClickUp|Slack|Zoom|HubSpot|Salesforce|Zoho CRM|Mailchimp|Klaviyo|Hootsuite|Buffer|Sprout Social|Later|Meta Business Suite|Semrush|Ahrefs|Hotjar|Shopify|Wix|Squarespace|Zapier|Make (Integromat)|Airtable|QuickBooks|Xero|Sage|SAP|Oracle|Git|GitHub|GitLab|VS Code|Postman|Stripe|ChatGPT|Claude|Midjourney",
  },
  "Soft skills": {
    category: "soft",
    skills:
      "Communication|Written communication|Public speaking|Presentation skills|Teamwork|Collaboration|Leadership|People management|Problem solving|Critical thinking|Creativity|Attention to detail|Time management|Organisation|Adaptability|Resilience|Emotional intelligence|Empathy|Conflict resolution|Decision making|Analytical thinking|Self-motivation|Work ethic|Multitasking|Prioritisation|Active listening|Interpersonal skills|Customer focus|Cultural awareness|Remote working|Networking|Initiative|Reliability",
  },
  Languages: {
    category: "language",
    skills:
      "English|French|Spanish|Portuguese|German|Italian|Dutch|Arabic|Mandarin Chinese|Cantonese|Japanese|Korean|Hindi|Urdu|Bengali|Punjabi|Russian|Polish|Turkish|Swahili|Yoruba|Igbo|Hausa|Pidgin English|Twi|Amharic|Zulu|Afrikaans|British Sign Language",
  },
};

export const SKILL_CATALOGUE: CatalogueSkill[] = Object.entries(RAW).flatMap(([group, { category, skills }]) =>
  skills.split("|").map((name) => ({ name, category, group })),
);

/**
 * Ranks skills for a search: exact match, then names starting with the query,
 * then words starting with it, then anywhere. Case-insensitive.
 */
export function searchSkills<T extends { name: string }>(skills: T[], query: string, limit = 8): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const scored: { skill: T; score: number }[] = [];
  for (const skill of skills) {
    const name = skill.name.toLowerCase();
    let score = -1;
    if (name === q) score = 0;
    else if (name.startsWith(q)) score = 1;
    else if (name.split(/[\s/().-]+/).some((w) => w.startsWith(q))) score = 2;
    else if (name.includes(q)) score = 3;
    if (score >= 0) scored.push({ skill, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.skill.name.length - b.skill.name.length || a.skill.name.localeCompare(b.skill.name))
    .slice(0, limit)
    .map((s) => s.skill);
}
