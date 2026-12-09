// IPL 2027 auction shortlist (282 players, Goa, 16 Dec 2026). Base prices in lakh.
// Format per set:  SETCODE|Name[,country][,base];...   blank country = India, blank base = 30 (uncapped default)
const CC = { NZ: 'New Zealand', AU: 'Australia', SL: 'Sri Lanka', WI: 'West Indies', EN: 'England', SA: 'South Africa', AF: 'Afghanistan', ZW: 'Zimbabwe', US: 'USA' };
const RAW = `
BA1|Bevon Jacobs,NZ,200;Daryl Mitchell,NZ,200;Jake Fraser-McGurk,AU,200;Karun Nair,,75;Pathum Nissanka,SL,75;Shimron Hetmyer,WI,200;Sineth Jayawardena,SL,75
AL1|Ben Stokes,EN,200;Deepak Hooda,,75;Dian Forrester,SA,75;Duan Jansen,SA,100;Nathan Smith,NZ,100;Rachin Ravindra,NZ,200;Shamar Springer,WI,75;Wanindu Hasaranga,SL,200
WK1|Connor Esterhuizen,SA,75;Kusal Mendis,SL,100;Rahul Tripathi,,75;Shai Hope,WI,200
FA1|Akash Deep,,100;Anrich Nortje,SA,200;Avesh Khan,,200;Deepak Chahar,,200;Jaydev Unadkat,,100;Matheesha Pathirana,SL,200;Trent Boult,NZ,200;Tushar Deshpande,,100
SP1|Allah Mohammad Ghazanfar,AF,150;Arab Gul,AF,75;Maheesh Theekshana,SL,100;Mujeeb Ur Rahman,AF,200
UBA1|Himmat Singh;Mahipal Lomror,,40;Nitish Rana,,50;Pukhraj Mann;Sahil Parakh;Shahrukh Khan;Uday Saharan;Yash Dhull
UAL1|Khilan Patel;Krish Bhagat;M Hemanth Reddy;Manvanth Kumar;Nehal Wadhera;Prashant Veer;Sukhdeep Singh Bajwa;Vikalp Tiwari
UWK1|Abishek Porel,,40;Bipin Saurabh;Mohammed Azharuddeen;Ravi Singh;SDNV Prasad;Siddharth Joon;Tejasvi Dahiya;Yash Dalal
UFA1|Abhilash Shetty;Mohammed Izhar;Money Grewal;Naman Tiwari;Onkar Tarmale;Pratyush Kumar;Raj Limbani;Satyanarayana Raju
USP1|Badal Rawat;Bailapudi Yeswanth;Gurdeep Singh Sodhi;Kartik Chadha;Kumar Kartikeya;Mayank Markande;Satvik Deswal;Shivam Shukla
AL2|Dan Lawrence,EN,200;James Coles,EN,75;Keemo Paul,WI,150;Michael Bracewell,NZ,200;Nikhil Chaudhary,AU,100;Tom Curran,EN,200;Wiaan Mulder,SA,200;Will Sutherland,AU,75
FA2|Kuldeep Sen,,75;Mahli Beardman,AU,200;Riley Meredith,AU,150;Shamar Joseph,WI,75;Shivam Mavi,,75;Sonny Baker,EN,200;Spencer Johnson,AU,200;Umran Malik,,75
UBA2|Aaryavir Sehwag;Abhinav Manohar;Ashwin Hebbar;Atharva Taide;Balasubramaniam Sachin;Kodimela Himateja;Shikhar Mohan;Vihaan Malhotra
UAL2|Emanjot Singh Chahal;Karan Lal;Mangesh Yadav;Md Kounain Quraishi;Nachiket Bhute;Samant Jakhar;Sanvir Singh;Yudhvir Singh
UWK2|Andries Gous,US,50;Aryan Juyal;Harvansh Pangalia;Harvik Desai;Kunal Chandela;Kunal Singh Rathore;Robin Minz;Ruchit Ahir
UFA2|Chetan Sakariya;Harsh Raj;Ishant Sharma,,50;M Nidheesh;Rishabh Rajput;Safvan Patel;Simarjeet Singh;Vivek Shelar
USP2|Amit Kumar;Jhathavedh Subramanyan;Karthik B Nair;Mohit Rathee;Rahul Bhutra;Rohan Bhutra;Vignesh Puthur;Vishal Nishad
AL3|Daniel Sams,AU,150;David Wiese,SA,150;Matthew Forde,WI,125;Mohammad Nabi,AF,100;Nqobani Mokoena,SA,75;Roston Chase,WI,75
FA3|Adam Milne,NZ,200;Blessing Muzarabani,ZW,75;Dilshan Madushanka,SL,75;Fazalhaq Farooqi,AF,200;Gerald Coetzee,SA,200;Ottneil Baartman,SA,100;Umesh Yadav,,100;Will O'Rourke,NZ,200
UBA3|Ajay Mandal;Aman Mokhade;Ankit Kumar;Anmolpreet Singh;Jay Jain;Manan Vohra;Paul Walter,EN,50;Rahul Kumar
UAL3|Arjun Rajput;Ayush Vartak;Deepesh Devendran;Kartik Yadav;Mohit Ulva;R S Ambrish;Tripuresh Singh;Varun Bisht
UWK3|Abhishek Pathak;Aditya Raval;Ashish Siwach;Athish SR;Dinesh Bana;Hardik Tamore;Rituraj Sharma;Tushar Raheja
UFA3|Jakeem Pollard,WI,40;KM Asif;Kuldip Yadav;Navpreet Singh;Pranav Ragavendra;Sahil Bhaskar;Sayan Ghosh;Tom Balkin,AU
USP3|Aniket Rahal;Jassinder Singh;Jikku Bright;Jishan Adil;Khairullah Nikmal,AF;Mayur Patel;Ramesh Kumar;Tejpreet Singh
AL4|Chris Green,AU,75;Dunith Wellalage,SL,100;Eathan Bosch,SA,75;Jason Smith,SA,75;Zak Foulkes,NZ,100
FA4|Billy Stanlake,AU,125;Dushmantha Chameera,SL,100;Kwena Maphaka,SA,75;Lizaad Williams,SA,75;Matthew Fisher,NZ,100
UBA4|Aarya Desai;Adarsh Singh;Danish Malewar;Parth Choudhary;Rohan Kunnummal;Sachin Yadav;Salman Nizar;Yajas Sharma
UAL4|Aman Bhadoriya;Arjun Azad;Aryaman Singh;Maxwell Swaminathan;Pugazhendi Akash;Ritik Tada;Sunny Sandhu;Yash Kadam
UFA4|Anshuman Hooda;Arbind Rai;Atif Mushtaq;Ishant Bhardwaj;JJ Basson,SA;Rakshan Readdi;Vidwath Kaverappa;Vijay Kumar
FA5|Blair Tickner,NZ,100;Jayden Seales,WI,150;Matthew Potts,EN,75;Reece Topley,EN,75;Richard Gleeson,EN,150
UBA5|Anirudh Singh;Anmol Sharma;Matthew de Villiers,SA;Musaif Ajaz;Rahul Raj Namala
UAL5|Atharva Ankolekar;Daksh Kamra;Dev Lakra;Eden Apple Tom;Jordan Thompson,EN,50;Madhav Singh Pathania;Sairaj Patil;Swapnil Singh
UFA5|Divansh Rawat,,50;Ganesh Suthar;Jitender Rana;Lalit Yadav;Manit Jasrotia;Parush Mandal
UBA6|Dheeraj Kumar;S Sooraj Varma;Shubham Khajuria;Sumeir Zaveri;Yash Bhatia
UAL6|Aman Khan;Atit Sheth;Chiragvir Dhindsa;Hrithik Shokeen;Mayank Rawat;Praveen Dubey;Tanush Kotian;Yuvraj Chaudhary
UFA6|Ajay Yadav;Gideon Peters,SA;Harsh Tanna;Irfan Umair;Sayed Irfan Aftab;Sunil Kumar
UAL7|Divyansh Joshi;Kartik Siddhu;R Rajkumar;Rajandeep Singh;Sammar Gajjar;Shubhang Hegde;Vanshaj Sharma;Yash Dabas
UAL8|Amshi de Silva,US,40;Aryan Pandey;Ashwanth Valthapa;Harsh Tyagi;Luckyraj Vaghela;Mopada Ravikiran;Rohit Kumar;Yash Rathod
UAL9|Ankit Dabas;Irfan ul-Haq;Jitender Pal;Jonty Sidhu;Pavan Shankar;Rohan Rana;Siddhant Bansal;Sumit Sharma
`;
const ROLE = { BA: 'Batter', AL: 'All-rounder', WK: 'Wicketkeeper', FA: 'Bowler', SP: 'Bowler' };
export const PLAYERS = [];
RAW.trim().split('\n').forEach((line, i) => {
  const [code, rest] = line.split('|');
  const capped = !code.startsWith('U');
  const key = code.replace(/^U/, '').slice(0, 2);
  const role = ROLE[key] || 'Bowler';
  rest.split(';').forEach(e => {
    const [name, cc = '', base = ''] = e.split(',');
    PLAYERS.push({
      id: PLAYERS.length + 1, name, country: cc ? CC[cc] : 'India', overseas: !!cc, role,
      setNo: i + 1, setCode: code, base: base ? +base : 30, capped,
      imageUrl: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundColor=17243a&fontFamily=Arial&fontWeight=800`,
    });
  });
});
