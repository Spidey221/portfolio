// Site content. Empty link strings are hidden.

export const links = {
  email: 'nikunj.agr0905@gmail.com',
  github: 'https://github.com/Spidey221',
  linkedin: 'https://www.linkedin.com/in/nikunj-agrawal04',
  youtube: '',
  cv: '', // '/cv.pdf' once public/cv.pdf exists
};

// status: 'working' | 'building' | 'simulation' | 'research'
export const projects = [
  {
    id: 'trustcase',
    name: 'TrustCase',
    summary: 'A shipment case that can prove nobody opened it.',
    status: 'working',
    statusLabel: 'Prototype working',
    does:
      'An ESP32 inside the case watches temperature, motion and light. Every reading is chained into a SHA-256 hash log tied to the chip’s eFuse identity, so a gap or edit in the record shows. The receiver disarms it by scanning a QR code, and that only works near the expected delivery location.',
    built:
      'ESP32 with DHT22, MPU6050 and LDR sensors, publishing over MQTT. Node.js and MongoDB Atlas backend batches records into Merkle trees. React dashboard with the printable disarm QR, GPS geofencing and Telegram alerts for tamper events. A Solidity contract is written but deliberately not deployed.',
    notes:
      'The first device-identity idea, a PUF from ADC noise, was too unstable, so I switched to the eFuse MAC. Also fixed an MQTT buffer overflow and a dead GPIO34 pin, and dropped the ESP32-CAM after it refused to flash reliably. There’s an IEEE paper draft and a filed invention disclosure.',
    stack: ['ESP32', 'C++', 'MQTT', 'Node.js', 'MongoDB', 'React', 'Solidity'],
  },
  {
    id: 'hospital-robot',
    name: 'Hospital logistics robot',
    summary: 'A mobile manipulator that runs hospital deliveries without spreading contamination.',
    status: 'simulation',
    statusLabel: 'In simulation',
    does:
      'Handles routine hospital logistics, like urgent STAT deliveries and waste or hazardous-waste pickup, while keeping clean and contaminated loads apart so it never carries infection from one ward to the next.',
    built:
      'Simulation first in NVIDIA Isaac Sim with Python. The physical version is a 4WD chassis with 300 RPM BO motors on a DRV8833 driver, three VL53L0X distance sensors, a 3S LiPo stepped down through an LM2596, and an ESP32 running it. The 5-DOF arm uses MG90S servos.',
    notes:
      'The software is ahead of the hardware right now. I’m 3D printing the whole arm, from base to gripper, on the college lab printer instead of buying an acrylic bracket kit.',
    stack: ['Isaac Sim', 'Python', 'ESP32', 'DRV8833', 'VL53L0X', '3D printing'],
  },
  {
    id: 'tapi',
    name: 'Tapi river water quality',
    summary: 'Satellite imagery and ML to estimate water quality where there are no sensors.',
    status: 'research',
    statusLabel: 'Research',
    does:
      'Tries to predict river water-quality parameters for the Tapi from satellite data, since the river has very few ground monitoring stations.',
    built: 'Satellite band data, in-situ records from other rivers for training, and cross-site validation.',
    notes:
      'The main hypothesis, using CDOM as a proxy for salinity, failed across several independent tests. Dissolved oxygen was the only parameter that predicted reliably across sites. Next I’m testing transfer from Ganga data instead of foreign estuaries.',
    stack: ['Python', 'Remote sensing', 'ML', 'Validation'],
  },
  {
    id: 'ml-lab',
    name: 'ml-foundations-lab',
    summary: 'Machine learning rebuilt from scratch in NumPy, one stage at a time.',
    status: 'working',
    statusLabel: 'Ongoing',
    does: 'Fifteen stages, from linear regression up, implemented without ML libraries so I understand what they hide.',
    built: 'Pure NumPy, with notes on what broke at each stage.',
    notes: 'Each stage’s README has a “things that went wrong” section.',
    stack: ['Python', 'NumPy'],
  },
];

export const toolkit = [
  {
    group: 'Embedded',
    items: ['ESP32 and Arduino', 'C and C++', 'I²C, SPI and PWM', 'Motor drivers and ToF sensors', 'Battery and power design', '3D printing'],
  },
  {
    group: 'Robotics',
    items: ['ROS 2 Jazzy', 'NVIDIA Isaac Sim', 'Gazebo Harmonic', 'URDF and Xacro', 'Inverse kinematics', 'Webots'],
  },
  { group: 'Software', items: ['Python, FastAPI', 'Node.js, MongoDB', 'React and Vite', 'MQTT', 'Arch Linux'] },
  { group: 'ML and security', items: ['NumPy, PyTorch', 'Satellite remote sensing', 'Hash chains and Merkle trees', 'Solidity (Polygon Amoy)'] },
];
