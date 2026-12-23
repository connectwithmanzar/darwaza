// Made-up students for testing the AI. avoid: titles that would clearly be a wrong pick for them.
export const STUDENTS = [
  { say: "Python and React student, India", me: { field: "Software", where: "India", level: "ug", grad: "2027", exp: "0", home: "india", skills: "Python, React", course: "B.Tech computer science, final year" }, avoid: /weld|mechanical|civil|sales|marketing|recruit|kitchen/i },
  { say: "Commerce student, no skills given", me: { field: "Finance", where: "India and the Gulf", level: "ug", grad: "2028", exp: "0", home: "india", skills: "", course: "" }, avoid: /software|developer|design(er)?\b|marketing|kitchen|\bCA\b|article trainee/i },
  { say: "Mechanical engineer who wants the Gulf", me: { field: "Core engineering & science", where: "Anywhere in the Gulf", level: "ug", grad: "2027", exp: "0", home: "india", skills: "AutoCAD, SolidWorks", course: "B.E. mechanical" }, avoid: /software|marketing|account|front office|kitchen/i },
  { say: "Designer who turned down video work", me: { field: "Design", where: "India", level: "ug", grad: "2027", exp: "0", home: "india", skills: "Figma, Canva", course: "B.Des" }, nope: [{ id: "x", t: "Video Editing Intern", c: "None", city: "", n: "India", why: "work" }], avoid: /video|software engineer|mechanical/i },
  { say: "Data student with SQL and Excel", me: { field: "Data & AI", where: "India and the Gulf", level: "ug", grad: "2027", exp: "0", home: "india", skills: "SQL, Excel", course: "BSc statistics" }, avoid: /market research|game|sales|recruit/i },
];
