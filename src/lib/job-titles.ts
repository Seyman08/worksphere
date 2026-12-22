/**
 * Job titles across every kind of work. Used for search suggestions, and
 * (the `search` ones) as the words Worksphere searches the job sites for,
 * a different set each run, so every kind of job is covered every few days.
 */
export type TitleGroup = { group: string; titles: string[] };

export const JOB_TITLES: TitleGroup[] = [
  { group: "Software and web", titles: ["Software Engineer", "Software Developer", "Front End Developer", "Frontend Engineer", "Back End Developer", "Full Stack Developer", "Web Developer", "WordPress Developer", "Shopify Developer", "React Developer", "Next.js Developer", "JavaScript Developer", "TypeScript Developer", "PHP Developer", "Laravel Developer", "Python Developer", "Django Developer", "Java Developer", "C# .NET Developer", "Node.js Developer", "Ruby on Rails Developer", "Go Developer", "Mobile App Developer", "iOS Developer", "Android Developer", "Flutter Developer", "React Native Developer", "Game Developer", "Unity Developer", "Embedded Software Engineer", "DevOps Engineer", "Site Reliability Engineer", "Cloud Engineer", "AWS Engineer", "Platform Engineer", "QA Engineer", "Software Tester", "Test Automation Engineer", "Solutions Architect", "Technical Lead", "Engineering Manager", "Webflow Developer", "Wix Designer", "Salesforce Developer", "Blockchain Developer", "Smart Contract Developer"] },
  { group: "Data and AI", titles: ["Data Annotator", "Data Labeller", "AI Trainer", "AI Data Trainer", "AI Rater", "Search Quality Rater", "Prompt Engineer", "Content Moderator", "Data Entry Clerk", "Data Analyst", "Data Scientist", "Data Engineer", "Machine Learning Engineer", "AI Engineer", "Business Intelligence Analyst", "Power BI Developer", "Analytics Engineer", "Database Administrator", "Research Analyst", "Statistician", "Transcriptionist", "Translator", "Linguist", "Localization Specialist"] },
  { group: "Design and creative", titles: ["Graphic Designer", "UI Designer", "UX Designer", "UI/UX Designer", "Product Designer", "Web Designer", "Motion Designer", "Brand Designer", "Illustrator", "Video Editor", "Videographer", "Photographer", "Photo Editor", "3D Artist", "Animator", "Content Creator", "UGC Creator", "Art Director", "Creative Director", "Interior Designer", "Fashion Designer", "Makeup Artist"] },
  { group: "Marketing and content", titles: ["Digital Marketing Manager", "Digital Marketing Executive", "Marketing Manager", "Marketing Assistant", "Social Media Manager", "Social Media Assistant", "Community Manager", "Content Writer", "Copywriter", "Content Strategist", "SEO Specialist", "PPC Specialist", "Email Marketing Specialist", "Growth Marketer", "Performance Marketer", "Brand Manager", "PR Officer", "Communications Officer", "Influencer Marketing Manager", "Campaign Manager", "Marketing Coordinator", "Technical Writer", "Ghostwriter", "Editor", "Journalist", "Proofreader"] },
  { group: "Sales and customers", titles: ["Sales Executive", "Sales Representative", "Business Development Manager", "Account Manager", "Account Executive", "Sales Development Representative", "Customer Success Manager", "Customer Service Representative", "Customer Support Agent", "Call Centre Agent", "Telesales Agent", "Retail Assistant", "Sales Assistant", "Store Manager", "Cashier", "Merchandiser", "Real Estate Agent", "Estate Agent", "Insurance Agent", "Recruitment Consultant"] },
  { group: "Business and admin", titles: ["Virtual Assistant", "Executive Assistant", "Personal Assistant", "Administrative Assistant", "Office Manager", "Receptionist", "Project Manager", "Project Coordinator", "Product Manager", "Product Owner", "Scrum Master", "Business Analyst", "Operations Manager", "Operations Assistant", "Management Consultant", "HR Manager", "HR Assistant", "Recruiter", "Talent Acquisition Specialist", "Payroll Officer", "Procurement Officer", "Supply Chain Analyst", "Event Coordinator", "Event Planner"] },
  { group: "Finance and legal", titles: ["Accountant", "Accounts Assistant", "Bookkeeper", "Financial Analyst", "Finance Manager", "Auditor", "Tax Advisor", "Credit Controller", "Financial Advisor", "Investment Analyst", "Risk Analyst", "Compliance Officer", "AML Analyst", "Paralegal", "Legal Assistant", "Solicitor", "Lawyer", "Contract Manager"] },
  { group: "Health and care", titles: ["Nurse", "Registered Nurse", "Mental Health Nurse", "Healthcare Assistant", "Care Assistant", "Support Worker", "Carer", "Doctor", "Pharmacist", "Pharmacy Assistant", "Dental Nurse", "Physiotherapist", "Occupational Therapist", "Radiographer", "Paramedic", "Midwife", "Medical Receptionist", "Medical Coder", "Social Worker", "Counsellor", "Psychologist", "Nutritionist", "Personal Trainer"] },
  { group: "Education", titles: ["Teacher", "Primary Teacher", "Secondary Teacher", "Teaching Assistant", "Tutor", "Online Tutor", "English Teacher", "ESL Teacher", "Lecturer", "Nursery Practitioner", "SEN Teaching Assistant", "Exam Invigilator", "Curriculum Developer", "Instructional Designer"] },
  { group: "Hospitality and events", titles: ["Bartender", "Bar Staff", "Barista", "Waiter", "Waitress", "Server", "Chef", "Sous Chef", "Commis Chef", "Kitchen Porter", "Cook", "Hotel Receptionist", "Housekeeper", "Room Attendant", "Restaurant Manager", "Events Staff", "Steward", "Front of House", "Catering Assistant"] },
  { group: "Driving, warehouse and trades", titles: ["Delivery Driver", "HGV Driver", "Van Driver", "Courier", "Taxi Driver", "Warehouse Operative", "Picker Packer", "Forklift Driver", "Logistics Coordinator", "Stock Controller", "Cleaner", "Security Officer", "Door Supervisor", "Electrician", "Plumber", "Carpenter", "Mechanic", "Maintenance Technician", "Construction Labourer", "Site Manager", "Painter and Decorator", "Factory Operative", "Production Operative", "Machine Operator"] },
  { group: "Engineering and science", titles: ["Mechanical Engineer", "Electrical Engineer", "Civil Engineer", "Structural Engineer", "Chemical Engineer", "Process Engineer", "Quality Engineer", "Manufacturing Engineer", "Project Engineer", "Field Service Engineer", "Lab Technician", "Laboratory Scientist", "Biomedical Scientist", "Environmental Consultant", "Surveyor", "Quantity Surveyor", "Architect", "CAD Technician"] },
  { group: "IT and security", titles: ["IT Support Technician", "IT Support Analyst", "Helpdesk Analyst", "Network Engineer", "Systems Administrator", "Cyber Security Analyst", "Security Engineer", "Penetration Tester", "SOC Analyst", "IT Manager", "IT Project Manager"] },
  { group: "Public service", titles: ["Prison Officer", "Police Officer", "Civil Servant", "Administrative Officer", "Customs Officer", "Council Officer", "Charity Fundraiser", "Volunteer Coordinator", "Youth Worker"] },
  { group: "Early career", titles: ["Graduate Scheme", "Graduate Trainee", "Internship", "Summer Internship", "Placement Year", "Apprenticeship", "Trainee", "Entry Level", "Part Time", "Weekend Job", "Student Job", "Remote Job", "Work From Home"] },
];

export const ALL_TITLES: string[] = [...new Set(JOB_TITLES.flatMap((g) => g.titles))];

/** What the job sites are searched for: every title, as plain search words. */
export const SEARCH_TERMS: string[] = [...new Set(ALL_TITLES.map((t) => t.replace(/[/.]/g, " ").replace(/\s+/g, " ").trim().toLowerCase()))];

/**
 * A different slice of SEARCH_TERMS each half-day (the job sites are searched
 * twice a day), so the whole list gets searched every few days without going
 * over the sites' limits.
 */
export function rotatingTerms(size: number, now = new Date()): string[] {
  const n = SEARCH_TERMS.length;
  if (size >= n) return SEARCH_TERMS;
  const slot = Math.floor(now.getTime() / (12 * 3_600_000)); // a new slice every 12 hours
  const start = (slot * size) % n;
  return Array.from({ length: size }, (_, i) => SEARCH_TERMS[(start + i) % n]!);
}
