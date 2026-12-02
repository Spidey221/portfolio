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
    id: 'mantis',
    name: 'Project MANTIS',
    summary: 'A drone that adjusts its fins to the wind and perches like an insect.',
    status: 'simulation',
    statusLabel: 'In simulation',
    does:
      'A bio-inspired aerial robot: a quadrotor base with adaptive aerodynamic fins, articulated perching legs and wind-aware flight. I’m building it simulation-first and will buy the hardware once the physics says it’s worth it.',
    built:
      'Full articulated URDF/Xacro model with 10 moving joints, validated in RViz. It stands and lifts off in Gazebo Harmonic. ROS 2 Jazzy in WSL2, with ArduPilot SITL next for real flight control and wind.',
    notes:
      'Before scaling up I’m building Prototype 0: a cardboard pendulum rig with a fan, measuring with an MPU6050 whether an adaptive fin cuts wind-induced swing compared with a fixed one.',
    stack: ['ROS 2', 'Gazebo', 'URDF/Xacro', 'ArduPilot SITL', 'MPU6050'],
  },
  {
    id: 'glove-arm',
    name: 'Glove-controlled arm',
    summary: 'A 4-DoF robot arm that copies my hand through a sensor glove.',
    status: 'building',
    statusLabel: 'Building',
    does:
      'Flex sensors on the fingers drive the gripper and an MPU6050 on the wrist drives the joints. Move your hand and the arm follows.',
    built:
      'Cardboard frame, six MG90S servos with doubled shoulder and elbow joints for torque, and a PCA9685 servo driver on two ESP32s. 2S 18650 power with a boost converter.',
    notes:
      'The logic rail and both servo rails passed testing, and all six servos are centred with horns fitted. I’m documenting each build step on YouTube.',
    stack: ['ESP32', 'PCA9685', 'MPU6050', 'Flex sensors', 'C++'],
  },
  {
    id: 'soundsense',
    name: 'SoundSense',
    summary: 'A wearable that turns important sounds into vibrations.',
    status: 'building',
    statusLabel: 'Live testing',
    does:
      'It listens for events like alarms and horns in real time and signals each one with a vibration on the wrist, for people who can’t rely on hearing them.',
    built: 'ESP32 with a microphone and a vibration motor running on-device sound event classification.',
    notes:
      'In live testing, car horns and a baby crying are still getting classified as a fire alarm. That’s what I’m fixing now.',
    stack: ['ESP32', 'TinyML', 'Audio DSP', 'Haptics'],
  },
  {
    id: 'net-analyzer',
    name: 'Pocket network analyzer',
    summary: 'A battery-powered box that measures how good a Wi-Fi network really is.',
    status: 'working',
    statusLabel: 'Working',
    does:
      'Joins a network and measures latency, round-trip time, jitter and packet loss, with results on an OLED and a quick health read on an LED strip.',
    built:
      'ESP32, 0.96" OLED, WS2812B strip and WiFiManager for setup. Powered by a single 18650 through a TP4056 and a boost converter tuned to 5.0 V, all in a cardboard enclosure.',
    notes:
      'I only had one veroboard, so the power stage got soldered and everything else stayed on a hidden breadboard.',
    stack: ['ESP32', 'Networking', 'WS2812B', 'Power electronics'],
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
  { group: 'Embedded', items: ['ESP32 and Arduino', 'C and C++', 'I²C, SPI and PWM', 'Sensor fusion (IMU)', 'Battery and power design'] },
  { group: 'Robotics', items: ['ROS 2 Jazzy', 'Gazebo Harmonic', 'URDF and Xacro', 'Webots', 'Inverse kinematics'] },
  { group: 'Software', items: ['Python, FastAPI', 'Node.js, MongoDB', 'React and Vite', 'MQTT', 'Arch Linux'] },
  { group: 'ML and security', items: ['NumPy, PyTorch', 'TinyML', 'Hash chains and Merkle trees', 'Solidity (Polygon Amoy)'] },
];
