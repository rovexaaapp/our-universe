export const worlds = [
  { id: 'home', name: 'The Sun of Us', planet: 'sun', label: 'THE SUN', heading: 'At the heart', accent: 'of it all.', copy: 'At the center of the sky is a familiar light.', radius: 2.3, position: [-12, 5, -9], air: '#f29842' },
  { id: 'beginning', name: 'The Beginning', planet: 'earth', heading: 'The day our paths', accent: 'first crossed.', copy: 'The first chapter begins here.', radius: 2.6, position: [14, 6, -4], air: '#4289ec' },
  { id: 'distance', name: 'The Distance', planet: 'moon', heading: 'A little quiet', accent: 'between the stars.', copy: 'A quiet chapter between the stars.', radius: 1.8, position: [7, -5, -12] },
  { id: 'reunion', name: 'Finding You Again', planet: 'mars', heading: 'Our paths', accent: 'met again.', copy: 'Some paths find their way back to each other.', radius: 2.35, position: [-16, -5, -4], air: '#c47245' },
  { id: 'love', name: 'The Day I Chose Love', planet: 'saturn', heading: 'The day I finally', accent: 'told you.', copy: 'A few words can change the way a whole sky feels.', radius: 2.65, position: [0, 0, 0], air: '#cab290', rings: true },
  { id: 'memories', name: 'The Memory Galaxy', planet: 'jupiter', label: 'THE ARCHIVE', heading: 'Moments', accent: 'in starlight.', copy: 'Choose a star, or look through the album.', radius: 3, position: [25, -4, -8], air: '#d0a78e' },
  { id: 'reasons', name: 'Reasons I Love You', planet: 'venus', label: 'LITTLE THINGS', heading: 'All the little', accent: 'reasons.', copy: 'Read a reason whenever you need a little light.', radius: 2.1, position: [-26, 1, -13], air: '#e4ad78' },
  { id: 'favorite', name: 'My Favorite Person', planet: 'neptune', label: 'MY FAVORITE PERSON', heading: 'The best part is', accent: 'you.', copy: 'I could spend all night looking for something beautiful out here. I’d still want to look at you.', radius: 2.5, position: [26, 11, 2], air: '#4375f9' },
  { id: 'future', name: 'Our Future', planet: 'mercury', label: 'THE OPEN SKY', heading: 'There is still', accent: 'so much sky.', copy: 'A quiet place to leave a wish for the years ahead.', radius: 1.8, position: [-24, -10, 2] },
  { id: 'midnight', name: 'The Midnight Planet', planet: 'earth', label: 'NEW YEAR 2027', heading: 'When the clock', accent: 'strikes midnight.', copy: 'Come back here when the clock reaches midnight.', radius: 2.7, position: [0, 13, -11], air: '#497ce5', night: true },
];

export const journey=['beginning','distance','reunion','love','home','memories','reasons','favorite','future','midnight'];
// Keep the existing Neptune editor record attached to the same world.
export const worldRecordKey=id=>id==='favorite'?'letters':id;

export const dateLabel = date => new Intl.DateTimeFormat('en', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(`${date}T00:00:00Z`));


const cairoCalendar = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Africa/Cairo',
});
export function cairoDate(at) {
  const parts=Object.fromEntries(cairoCalendar.formatToParts(at).map(({type,value})=>[type,value]));
  return [parts.year,parts.month,parts.day].join('-');
}
export const midnight = Date.parse('2026-12-31T22:00:00Z');

export function cairoMidnight(date) {
  const utc = Date.parse(`${date}T00:00:00Z`) / 1000;
  let before = utc - 4 * 3600;
  let after = utc;
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (cairoDate(new Date(middle * 1000)) < date) before = middle;
    else after = middle;
  }
  return after * 1000;
}

export const samples = [
  {id:'sample-earth', title:'The First Star', artwork:'/sample/beginning.webp', description:'An orbital view of Earth for the first chapter.'},
  {id:'sample-reunion', title:'Back in the Same Sky', artwork:'/sample/reunion.webp', description:'The surface of Mars, lit from the edge.'},
  {id:'sample-love', title:'The Ringed World', artwork:'/sample/love.webp', description:'Saturn and the shadow it casts across its rings.'},
];

export const sampleNotes = [];

export const sampleReasons = [];
