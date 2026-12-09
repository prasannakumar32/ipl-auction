// IPL 2027 retentions, purses (in lakh) and remaining auction slots (overseas slots).
// Source: CricTracker / CricHeroes retention lists (Nov 2026). Squads shown are the retained names.
const L = s => s.split(', ');
export const TEAMS = [
  { id: 'CSK', name: 'Chennai Super Kings', color: '#f9cd05', purse: 2805, slots: 6, os: 2, retained: L('Ruturaj Gaikwad, Sanju Samson, Ayush Mhatre, Urvil Patel, Dewald Brevis, Shivam Dube, Kartik Sharma, Sarfaraz Khan, Rahul Chahar, Noor Ahmad, Shreyas Gopal, Anshul Kamboj, Mukesh Choudhary, Gurjapneet Singh, Ramakrishna Ghosh, Jamie Overton, Akeal Hosein, Liam Livingstone, Jack Edwards') },
  { id: 'MI', name: 'Mumbai Indians', color: '#1f6fd1', purse: 3260, slots: 9, os: 2, retained: L('Rohit Sharma, Suryakumar Yadav, Jasprit Bumrah, Tilak Varma, Naman Dhir, Ryan Rickelton, Sherfane Rutherford, Quinton de Kock, Corbin Bosch, Will Jacks, Shardul Thakur, Raj Bawa, Mitchell Santner, Ashwani Kumar, Raghu Sharma, Arshdeep Singh') },
  { id: 'DC', name: 'Delhi Capitals', color: '#3a5bd9', purse: 3950, slots: 9, os: 4, retained: L('Axar Patel, KL Rahul, Prithvi Shaw, Sameer Rizvi, Ashutosh Sharma, Tristan Stubbs, David Miller, Lungi Ngidi, Mukesh Kumar, Auqib Nabi, Vipraj Nigam, Madhav Tiwari, Tripurana Vijay, Kyle Jamieson, Rishabh Pant, Zeeshan Ansari') },
  { id: 'LSG', name: 'Lucknow Super Giants', color: '#26c6da', purse: 4745, slots: 7, os: 3, retained: L('Mitchell Marsh, Aiden Markram, Nicholas Pooran, Josh Inglis, Ayush Badoni, Abdul Samad, Mukul Choudhary, Akshat Raghuvanshi, Himmat Singh, Shahbaz Ahmed, Digvesh Rathi, Prince Yadav, Mohsin Khan, Mayank Yadav, Akash Singh, Arjun Tendulkar, Kuldeep Yadav, Sam Curran') },
  { id: 'PBKS', name: 'Punjab Kings', color: '#e0334c', purse: 1860, slots: 6, os: 2, retained: L('Shreyas Iyer, Priyansh Arya, Prabhsimran Singh, Shashank Singh, Musheer Khan, Vishnu Vinod, Cooper Connolly, Marcus Stoinis, Azmatullah Omarzai, Marco Jansen, Suryansh Shedge, Xavier Bartlett, Ben Dwarshuis, Yash Thakur, Vyshak Vijaykumar, Yuzvendra Chahal, Harpreet Brar, Harnoor Singh, Hardik Pandya') },
  { id: 'RR', name: 'Rajasthan Royals', color: '#ea4c9b', purse: 2705, slots: 6, os: 3, retained: L('Riyan Parag, Yashasvi Jaiswal, Vaibhav Sooryavanshi, Dhruv Jurel, Shubham Dubey, Aman Rao, Lhuan Dre Pretorius, Donovan Ferreira, Dasun Shanaka, Ravindra Jadeja, Ravi Bishnoi, Yashraj Punja, Nandre Burger, Jofra Archer, Brijesh Sharma, Sandeep Sharma, Sushant Mishra, Mohammed Shami, M Siddharth') },
  { id: 'SRH', name: 'Sunrisers Hyderabad', color: '#ff7a00', purse: 4015, slots: 7, os: 3, retained: L('Pat Cummins, Abhishek Sharma, Ishan Kishan, Salil Arora, Aniket Verma, R Smaran, Heinrich Klaasen, Nitish Kumar Reddy, Eshan Malinga, Brydon Carse, Praful Hinge, Sakib Hussain, Harsh Dubey, Shivang Kumar, Krains Fuletra, T Natarajan, Khaleel Ahmed, Nathan Ellis') },
  { id: 'RCB', name: 'Royal Challengers Bengaluru', color: '#d11a2a', purse: 1415, slots: 5, os: 1, retained: L('Rajat Patidar, Virat Kohli, Phil Salt, Devdutt Padikkal, Jitesh Sharma, Tim David, Krunal Pandya, Romario Shepherd, Josh Hazlewood, Bhuvneshwar Kumar, Suyash Sharma, Abhinandan Singh, Rasikh Salam, Venkatesh Iyer, Jacob Duffy, Jordan Cox, Vicky Ostwal, Kanishk Chouhan, Yash Dayal') },
  { id: 'GT', name: 'Gujarat Titans', color: '#4b6cb7', purse: 875, slots: 3, os: 2, retained: L('Shubman Gill, Sai Sudharsan, Rahul Tewatia, Kumar Kushagra, Anuj Rawat, Jos Buttler, Tom Banton, Glenn Phillips, Washington Sundar, R Sai Kishore, Manav Suthar, Rashid Khan, Jayant Yadav, Jason Holder, Kagiso Rabada, Mohammad Siraj, Prasidh Krishna, Gurnoor Brar, Ashok Sharma, Arshad Khan, Prithvi Raj Yarra, Nishant Sidhu, Harshal Patel') },
  { id: 'KKR', name: 'Kolkata Knight Riders', color: '#7b3fb5', purse: 4165, slots: 8, os: 3, retained: L('Cameron Green, Sunil Narine, Rinku Singh, Varun Chakravarthy, Harshit Rana, Finn Allen, Manish Pandey, Rovman Powell, Angkrish Raghuvanshi, Ramandeep Singh, Tim Seifert, Sarthak Ranjan, Anukul Roy, Vaibhav Arora, Saurabh Dubey, Karthik Tyagi, Prashant Solanki') },
];

const retainedRoleNames = {
  CSK: {
    batsmen: L('Ruturaj Gaikwad, Ayush Mhatre, Dewald Brevis, Sarfaraz Khan'),
    bowlers: L('Rahul Chahar, Noor Ahmad, Shreyas Gopal, Anshul Kamboj, Mukesh Choudhary, Gurjapneet Singh, Akeal Hosein'),
    wicketkeepers: L('Sanju Samson, Urvil Patel, Kartik Sharma'),
    allRounders: L('Shivam Dube, Ramakrishna Ghosh, Jamie Overton, Liam Livingstone, Jack Edwards'),
  },
  MI: {
    batsmen: L('Rohit Sharma, Suryakumar Yadav, Tilak Varma, Naman Dhir, Sherfane Rutherford'),
    bowlers: L('Jasprit Bumrah, Ashwani Kumar, Raghu Sharma, Arshdeep Singh'),
    wicketkeepers: L('Ryan Rickelton, Quinton de Kock'),
    allRounders: L('Corbin Bosch, Will Jacks, Shardul Thakur, Raj Bawa, Mitchell Santner'),
  },
  DC: {
    batsmen: L('Prithvi Shaw, Sameer Rizvi, Ashutosh Sharma, David Miller'),
    bowlers: L('Lungi Ngidi, Mukesh Kumar, Auqib Nabi, Madhav Tiwari, Tripurana Vijay, Kyle Jamieson, Zeeshan Ansari'),
    wicketkeepers: L('KL Rahul, Tristan Stubbs, Rishabh Pant'),
    allRounders: L('Axar Patel, Vipraj Nigam'),
  },
  LSG: {
    batsmen: L('Akshat Raghuvanshi, Himmat Singh'),
    bowlers: L('Digvesh Rathi, Prince Yadav, Mohsin Khan, Mayank Yadav, Akash Singh, Kuldeep Yadav'),
    wicketkeepers: L('Nicholas Pooran, Josh Inglis, Mukul Choudhary'),
    allRounders: L('Mitchell Marsh, Aiden Markram, Ayush Badoni, Abdul Samad, Shahbaz Ahmed, Arjun Tendulkar, Sam Curran'),
  },
  PBKS: {
    batsmen: L('Shreyas Iyer, Priyansh Arya, Harnoor Singh'),
    bowlers: L('Xavier Bartlett, Ben Dwarshuis, Yash Thakur, Vyshak Vijaykumar, Yuzvendra Chahal'),
    wicketkeepers: L('Prabhsimran Singh, Vishnu Vinod'),
    allRounders: L('Shashank Singh, Musheer Khan, Cooper Connolly, Marcus Stoinis, Azmatullah Omarzai, Marco Jansen, Suryansh Shedge, Harpreet Brar, Hardik Pandya'),
  },
  RR: {
    batsmen: L('Yashasvi Jaiswal, Vaibhav Sooryavanshi, Shubham Dubey, Aman Rao'),
    bowlers: L('Ravi Bishnoi, Yashraj Punja, Nandre Burger, Jofra Archer, Brijesh Sharma, Sandeep Sharma, Sushant Mishra, Mohammed Shami, M Siddharth'),
    wicketkeepers: L('Dhruv Jurel, Lhuan Dre Pretorius, Donovan Ferreira'),
    allRounders: L('Riyan Parag, Dasun Shanaka, Ravindra Jadeja'),
  },
  SRH: {
    batsmen: L('Aniket Verma, R Smaran'),
    bowlers: L('Eshan Malinga, Praful Hinge, Sakib Hussain, Shivang Kumar, Krains Fuletra, T Natarajan, Khaleel Ahmed, Nathan Ellis'),
    wicketkeepers: L('Ishan Kishan, Salil Arora, Heinrich Klaasen'),
    allRounders: L('Pat Cummins, Abhishek Sharma, Nitish Kumar Reddy, Brydon Carse, Harsh Dubey'),
  },
  RCB: {
    batsmen: L('Rajat Patidar, Virat Kohli, Devdutt Padikkal, Tim David'),
    bowlers: L('Josh Hazlewood, Bhuvneshwar Kumar, Suyash Sharma, Abhinandan Singh, Rasikh Salam, Jacob Duffy, Vicky Ostwal, Yash Dayal'),
    wicketkeepers: L('Phil Salt, Jitesh Sharma, Jordan Cox'),
    allRounders: L('Krunal Pandya, Romario Shepherd, Venkatesh Iyer, Kanishk Chouhan'),
  },
  GT: {
    batsmen: L('Shubman Gill, Sai Sudharsan'),
    bowlers: L('R Sai Kishore, Manav Suthar, Kagiso Rabada, Mohammad Siraj, Prasidh Krishna, Gurnoor Brar, Ashok Sharma, Prithvi Raj Yarra, Harshal Patel'),
    wicketkeepers: L('Kumar Kushagra, Anuj Rawat, Jos Buttler, Tom Banton'),
    allRounders: L('Rahul Tewatia, Glenn Phillips, Washington Sundar, Rashid Khan, Jayant Yadav, Jason Holder, Arshad Khan, Nishant Sidhu'),
  },
  KKR: {
    batsmen: L('Rinku Singh, Manish Pandey, Angkrish Raghuvanshi, Sarthak Ranjan'),
    bowlers: L('Varun Chakravarthy, Harshit Rana, Vaibhav Arora, Saurabh Dubey, Karthik Tyagi, Prashant Solanki'),
    wicketkeepers: L('Finn Allen, Tim Seifert'),
    allRounders: L('Cameron Green, Sunil Narine, Rovman Powell, Ramandeep Singh, Anukul Roy'),
  },
};

const retainedRoles = [
  ['Batters', 'batsmen'],
  ['Bowlers', 'bowlers'],
  ['Wicketkeepers', 'wicketkeepers'],
  ['All-rounders', 'allRounders'],
];

TEAMS.forEach(team => {
  const groups = retainedRoleNames[team.id];
  const roleByName = new Map();
  for (const [label, key] of retainedRoles) {
    for (const name of groups[key]) {
      if (!team.retained.includes(name) || roleByName.has(name)) {
        throw new Error(`Invalid retained role assignment for ${team.id}: ${name}`);
      }
      roleByName.set(name, label);
    }
  }
  if (roleByName.size !== team.retained.length) {
    throw new Error(`Retained role assignments are incomplete for ${team.id}`);
  }
  team.retainedGroups = retainedRoles.map(([label]) => ({
    role: label,
    players: team.retained.filter(name => roleByName.get(name) === label),
  }));
});
