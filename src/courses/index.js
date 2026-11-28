// Every course, in the order they appear. Lessons are written by hand in *.course files and checked by
// courses.test.js: each solution must pass its tests, each starter must fail, and each predicted output is real.
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('./parse');
const concepts = require('./concepts');

const IDS = ['python', 'javascript', 'web', 'csharp', 'cpp'];
const courses = IDS.map((id) => parse(fs.readFileSync(path.join(__dirname, `${id}.course`), 'utf8'), `${id}.course`));

// The first unit of every course is free. The rest is Pro, but open to everyone while Pro is not for sale.
const FREE_UNITS = 1;

const byId = Object.fromEntries(courses.map((c) => [c.id, c]));
const lessons = new Map();
for (const c of courses) {
  c.units.forEach((u, ui) => {
    u.lessons.forEach((l, li) => {
      if (lessons.has(l.id)) throw new Error(`Lesson id used twice: ${l.id}`);
      lessons.set(l.id, { lesson: l, course: c.id, unit: ui, index: li, pro: ui >= FREE_UNITS });
    });
  });
}

// The order lessons are meant to be taken in, per course.
const order = (courseId) => byId[courseId].units.flatMap((u) => u.lessons.map((l) => l.id));

module.exports = { courses, byId, lessons, order, concepts, FREE_UNITS, IDS };
