/** Sample API responses matching each source's documented shape (Dec 2026). */
export const remoteOkResponse = [
  { legal: "Please link back (with follow, and without nofollow!) to the URL on Remote OK and mention Remote OK as a source." },
  {
    slug: "senior-react-developer-acme-123", id: "123", epoch: 1765700000, date: "2026-12-13T10:00:00+00:00",
    company: "Acme", position: "Senior React Developer", tags: ["react", "typescript", "node"],
    description: "<p>We need <strong>5+ years of experience</strong> with React &amp; TypeScript.</p><ul><li>Build UI</li><li>Ship &quot;fast&quot;</li></ul>",
    location: "Worldwide", salary_min: 90000, salary_max: 120000, url: "https://remoteok.com/remote-jobs/123", apply_url: "https://acme.example/apply",
  },
  { id: "124", position: "", url: "https://remoteok.com/remote-jobs/124" },
  {
    id: "125", position: "Customer Support Specialist (Part-Time)", company: "Helpful Co", description: "Help customers using Zendesk.",
    location: "", tags: ["support"], date: "2026-12-12T09:00:00+00:00", salary_min: 0, salary_max: 0, url: "https://remoteok.com/remote-jobs/125",
  },
];

export const jobicyPages = [
  {
    apiVersion: "2.4.1", jobCount: 1, nextCursor: "abc", hasMore: true,
    jobs: [{
      id: 168923, url: "https://jobicy.com/jobs/168923-event-marketing-associate", jobTitle: "Event Marketing Associate",
      companyName: "Paddle", jobIndustry: ["Marketing & Sales"], jobType: ["Full-Time"], jobGeo: "Ireland,  UK", jobLevel: "Any",
      jobDescription: "<p>Plan events. Use HubSpot and Canva. We are unable to offer visa sponsorship.</p>",
      pubDate: "2026-12-14T08:36:12+00:00", expiryDate: "2027-01-13T23:59:59+00:00",
    }],
  },
  {
    apiVersion: "2.4.1", jobCount: 1, nextCursor: null, hasMore: false,
    jobs: [{
      id: 168924, url: "https://jobicy.com/jobs/168924-senior-react-developer", jobTitle: "Senior React Developer",
      companyName: "Acme Inc.", jobType: ["Full-Time"], jobGeo: "Anywhere", jobLevel: "Senior",
      jobDescription: "<p>React and TypeScript.</p>", pubDate: "2026-12-13T12:00:00+00:00", expiryDate: "2027-01-12T23:59:59+00:00",
    }],
  },
];

export const greenhouseResponse = {
  jobs: [
    {
      id: 8172508, title: "Abuse Investigator", updated_at: "2026-10-07T19:02:27-04:00", first_published: "2026-09-03T13:32:53-04:00",
      location: { name: "Dublin" }, absolute_url: "https://stripe.com/jobs/search?gh_jid=8172508",
      content: "&lt;p&gt;Investigate abuse using SQL and Python.&lt;/p&gt;", departments: [{ name: "Security Analytics" }], company_name: "Stripe",
    },
    {
      id: 8172509, title: "Software Engineering Intern", updated_at: "2026-11-01T10:00:00Z", first_published: "2026-11-01T10:00:00Z",
      location: { name: "London, UK" }, absolute_url: "https://stripe.com/jobs/search?gh_jid=8172509", content: "<p>Java or Go.</p>", company_name: "Stripe",
    },
  ],
};

export const leverResponse = [
  {
    id: "1ff4a4e3", text: "Account Executive (Contract)", hostedUrl: "https://jobs.lever.co/spotify/1ff4a4e3", applyUrl: "https://jobs.lever.co/spotify/1ff4a4e3/apply",
    createdAt: 1765600000000, categories: { location: "New York, NY", commitment: "Contract", team: "Sales" }, workplaceType: "hybrid", country: "US",
    description: "<div>Sell.</div>", lists: [{ text: "Requirements", content: "<li>Salesforce</li><li>3+ years of experience in sales</li>" }],
    salaryRange: { min: 90000, max: 130000, currency: "usd", interval: "per-year-salary" },
  },
];

export const ashbyResponse = {
  jobs: [
    {
      id: "7458d4e9", title: "Engineering Manager - EU", department: "Engineering", employmentType: "FullTime", location: "Remote - European Union",
      publishedAt: "2026-12-04T14:29:08.532+00:00", isListed: true, isRemote: true, workplaceType: "Remote",
      jobUrl: "https://jobs.ashbyhq.com/Ashby/7458d4e9", applyUrl: "https://jobs.ashbyhq.com/Ashby/7458d4e9/application",
      descriptionHtml: "<p>Lead a team using TypeScript and PostgreSQL.</p>",
      compensation: { summaryComponents: [{ compensationType: "Salary", interval: "1 YEAR", currencyCode: "EUR", minValue: 150000, maxValue: 250000 }] },
    },
    { id: "hidden", title: "Unlisted", isListed: false, jobUrl: "https://jobs.ashbyhq.com/Ashby/hidden" },
  ],
};

export const smartRecruitersList = { offset: 0, limit: 100, totalFound: 1, content: [{ id: "743999" }] };
export const smartRecruitersDetail = {
  id: "743999", name: "Barista", releasedDate: "2026-12-10T09:00:00Z", company: { name: "Coffee Ltd" },
  location: { city: "Manchester", country: "gb", remote: false }, typeOfEmployment: { label: "Part-time" }, experienceLevel: { label: "Entry Level" },
  postingUrl: "https://jobs.smartrecruiters.com/CoffeeLtd/743999", applyUrl: "https://jobs.smartrecruiters.com/CoffeeLtd/743999?apply",
  jobAd: { sections: { jobDescription: { title: "Role", text: "<p>Make great coffee. Food hygiene certificate preferred.</p>" } } },
};

export const remotiveResponse = {
  "job-count": 2,
  jobs: [
    { id: 2090910, url: "https://remotive.com/remote-jobs/software-dev/wordpress-developer-2090910", title: "WordPress Developer", company_name: "PressCo",
      category: "Software Development", tags: ["wordpress", "php", "woocommerce"], job_type: "full_time", publication_date: "2026-12-12T10:00:00",
      candidate_required_location: "UK, Nigeria", salary: "$40k - $60k", description: "<p>Build WordPress themes with PHP and WooCommerce.</p>" },
    { id: 2090911, url: "not a url", title: "Broken" },
  ],
};

export const arbeitnowPages: Record<string, unknown> = {
  "https://www.arbeitnow.co.uk/api/job-board-api": {
    data: [{ slug: "barista-manchester-1", company_name: "Cafe UK", title: "Barista", description: "<p>Coffee.</p>", remote: false,
      url: "https://www.arbeitnow.co.uk/jobs/barista-manchester-1", tags: ["Hospitality"], job_types: ["Part-time"], location: "Manchester", created_at: 1765600000 }],
    links: { next: "https://www.arbeitnow.co.uk/api/job-board-api?page=2" },
  },
  "https://www.arbeitnow.co.uk/api/job-board-api?page=2": {
    data: [{ slug: "wp-dev-2", company_name: "Agency", title: "WordPress Developer", description: "WordPress, PHP", remote: true,
      url: "https://www.arbeitnow.co.uk/jobs/wp-dev-2", tags: [], job_types: ["Full-time"], location: "Remote", created_at: "2026-12-10T09:00:00Z" }],
    links: { next: "https://evil.example/steal" },
  },
};

export const reedResponse = {
  results: [
    { jobId: 55, employerName: "Digital Agency Ltd", jobTitle: "WordPress Developer", locationName: "Salford", minimumSalary: 30000, maximumSalary: 38000,
      currency: "GBP", expirationDate: "25/01/2027", date: "10/12/2026", jobDescription: "Join our team building WordPress sites...", jobUrl: "https://www.reed.co.uk/jobs/wordpress-developer/55" },
  ],
  totalResults: 1,
};

export const adzunaResponse = {
  results: [
    { id: "777", title: "Junior WordPress Developer", description: "WordPress and PHP", created: "2026-12-11T08:00:00Z", redirect_url: "https://www.adzuna.co.uk/jobs/land/ad/777",
      company: { display_name: "Web Co" }, location: { display_name: "Leeds, West Yorkshire", area: ["UK", "Yorkshire", "Leeds"] },
      salary_min: 25000, salary_max: 25000, salary_is_predicted: "1", contract_time: "full_time", category: { label: "IT Jobs" } },
  ],
};

export const joobleResponse = {
  totalCount: 1,
  jobs: [{ id: -8123, title: "WordPress Developer", location: "Lagos", snippet: "Build sites with <b>WordPress</b>", salary: "₦300,000 - ₦450,000 per month",
    source: "jobberman.com", type: "Full-time", link: "https://jooble.org/desc/-8123", company: "Lagos Digital", updated: "2026-12-12T00:00:00.0000000" }],
};
