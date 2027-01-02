-- phpMyAdmin SQL Dump
-- version 5.2.1
-- https://www.phpmyadmin.net/
--
-- Host: 127.0.0.1
-- Generation Time: Dec 26, 2026 at 08:48 AM
-- Server version: 10.4.32-MariaDB
-- PHP Version: 8.2.12

SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
START TRANSACTION;
SET time_zone = "+00:00";


/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!40101 SET NAMES utf8mb4 */;

--
-- Database: `dmeas_db`
--

-- --------------------------------------------------------

--
-- Table structure for table `agencies`
--

CREATE TABLE `agencies` (
  `agency_id` int(11) NOT NULL,
  `agency_name` varchar(100) NOT NULL,
  `agency_type` enum('POLICE','FIRE_RESCUE','DMC','HOSPITAL','LOCAL_GOV') NOT NULL,
  `contact_hotline` varchar(20) NOT NULL,
  `district` varchar(50) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `agencies`
--

INSERT INTO `agencies` (`agency_id`, `agency_name`, `agency_type`, `contact_hotline`, `district`) VALUES
(1, 'Sri Lanka Police Emergency', 'POLICE', '119', 'Colombo'),
(2, 'Fire & Rescue Department', 'FIRE_RESCUE', '110', 'Colombo'),
(3, 'Disaster Management Centre (DMC)', 'DMC', '117', 'Gampaha'),
(4, 'National Hospital Ambulance Service', 'HOSPITAL', '1990', 'Kandy');

-- --------------------------------------------------------

--
-- Table structure for table `alerts`
--

CREATE TABLE `alerts` (
  `alert_id` int(11) NOT NULL,
  `disaster_id` int(11) NOT NULL,
  `alert_message` text NOT NULL,
  `safety_instructions` text DEFAULT NULL,
  `channel` enum('IN_APP','SMS','EMAIL','ALL') DEFAULT 'IN_APP',
  `radius_km` decimal(5,2) DEFAULT 5.00,
  `sent_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `alerts`
--

INSERT INTO `alerts` (`alert_id`, `disaster_id`, `alert_message`, `safety_instructions`, `channel`, `radius_km`, `sent_at`) VALUES
(1, 1, 'Flood warning near Peliyagoda bridge', 'Move to higher ground immediately', 'IN_APP', 10.00, '2026-12-08 08:35:43'),
(14, 13, '⚠️ DMEAS Early Warning: FLOOD risk in Gampaha (Kelani River Basin). River Flow: 0.9 m³/s (3-day peak: 0.9 m³/s) | Rain: 0mm | Wind: 14.7 km/h.', 'Monitor river water levels, secure valuables, and follow DMC evacuation advisories.', 'IN_APP', 15.00, '2026-12-11 15:45:13'),
(15, 14, '⚠️ DMEAS Early Warning: FLOOD risk in Kalutara (Kalu Ganga Basin). River Flow: 353.0 m³/s (3-day peak: 353.0 m³/s) | Rain: 0.05mm | Wind: 3.1 km/h.', 'Monitor river water levels, secure valuables, and follow DMC evacuation advisories.', 'IN_APP', 15.00, '2026-12-11 15:45:14'),
(16, 15, '⚠️ DMEAS Early Warning: FLOOD risk in Matara (Nilwala Ganga Basin). River Flow: 1.8 m³/s (3-day peak: 3.3 m³/s) | Rain: 0.95mm | Wind: 4 km/h.', 'Monitor river water levels, secure valuables, and follow DMC evacuation advisories.', 'IN_APP', 15.00, '2026-12-19 10:10:51'),
(17, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'ALL', 15.00, '2026-12-21 14:10:50'),
(18, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'ALL', 15.00, '2026-12-21 14:19:47'),
(19, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'ALL', 15.00, '2026-12-21 14:24:09'),
(20, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'ALL', 15.00, '2026-12-21 14:29:54'),
(21, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'EMAIL', 15.00, '2026-12-21 14:41:44'),
(22, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'EMAIL', 15.00, '2026-12-21 14:46:40'),
(23, 1, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'EMAIL', 15.00, '2026-12-21 14:48:11'),
(24, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'EMAIL', 15.00, '2026-12-21 14:48:24'),
(25, 13, 'Test flood warning issued for the Yakkala area.', 'DMEAS system test — no action required.', 'EMAIL', 15.00, '2026-12-21 14:57:09');

-- --------------------------------------------------------

--
-- Table structure for table `disasters`
--

CREATE TABLE `disasters` (
  `disaster_id` int(11) NOT NULL,
  `reported_by` int(11) NOT NULL,
  `title` varchar(150) NOT NULL,
  `category` enum('FLOOD','LANDSLIDE','FIRE','STORM','INDUSTRIAL','ROAD_EMERGENCY') NOT NULL,
  `severity` enum('LOW','MEDIUM','HIGH','CRITICAL') NOT NULL,
  `description` text DEFAULT NULL,
  `location_name` varchar(150) NOT NULL,
  `latitude` decimal(10,8) NOT NULL,
  `longitude` decimal(11,8) NOT NULL,
  `weather_snapshot` varchar(100) DEFAULT NULL,
  `media_url` varchar(255) DEFAULT NULL,
  `current_status` enum('REPORTED','UNDER_INVESTIGATION','DISPATCHED','AREA_EVACUATED','UNDER_CONTROL','CLOSED') DEFAULT 'REPORTED',
  `reported_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `disasters`
--

INSERT INTO `disasters` (`disaster_id`, `reported_by`, `title`, `category`, `severity`, `description`, `location_name`, `latitude`, `longitude`, `weather_snapshot`, `media_url`, `current_status`, `reported_at`) VALUES
(1, 1, 'Kelani River Overflow', 'FLOOD', 'HIGH', 'Water level rising near Peliyagoda bridge', 'Peliyagoda, Gampaha', 6.96140000, 79.88370000, NULL, '/uploads/1796666477899.jpg', 'UNDER_INVESTIGATION', '2026-12-07 18:01:17'),
(13, 1, 'AUTO EARLY WARNING: FLOOD Risk in Gampaha (Kelani River Basin)', 'FLOOD', 'HIGH', 'DMEAS automated hydro-meteorological threshold alert triggered. River Flow: 0.9 m³/s (3-day peak: 0.9 m³/s) | Rain: 0mm | Wind: 14.7 km/h.', 'Gampaha (Kelani River Basin)', 7.08595500, 80.03333000, 'River Flow: 0.9 m³/s (3-day peak: 0.9 m³/s) | Rain: 0mm | Wind: 14.7 km/h', NULL, 'REPORTED', '2026-12-11 15:45:13'),
(14, 1, 'AUTO EARLY WARNING: FLOOD Risk in Kalutara (Kalu Ganga Basin)', 'FLOOD', 'HIGH', 'DMEAS automated hydro-meteorological threshold alert triggered. River Flow: 353.0 m³/s (3-day peak: 353.0 m³/s) | Rain: 0.05mm | Wind: 3.1 km/h.', 'Kalutara (Kalu Ganga Basin)', 6.58540000, 79.96070000, 'River Flow: 353.0 m³/s (3-day peak: 353.0 m³/s) | Rain: 0.05mm | Wind: 3.1 km/h', NULL, 'UNDER_CONTROL', '2026-12-11 15:45:14'),
(15, 1, 'AUTO EARLY WARNING: FLOOD Risk in Matara (Nilwala Ganga Basin)', 'FLOOD', 'HIGH', 'DMEAS automated hydro-meteorological threshold alert triggered. River Flow: 1.8 m³/s (3-day peak: 3.3 m³/s) | Rain: 0.95mm | Wind: 4 km/h.', 'Matara (Nilwala Ganga Basin)', 5.95490000, 80.55500000, 'River Flow: 1.8 m³/s (3-day peak: 3.3 m³/s) | Rain: 0.95mm | Wind: 4 km/h', NULL, 'REPORTED', '2026-12-19 10:10:51');

-- --------------------------------------------------------

--
-- Table structure for table `dispatches`
--

CREATE TABLE `dispatches` (
  `dispatch_id` int(11) NOT NULL,
  `disaster_id` int(11) NOT NULL,
  `agency_id` int(11) NOT NULL,
  `assigned_by` int(11) NOT NULL,
  `team_notes` varchar(255) DEFAULT NULL,
  `dispatched_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `dispatches`
--

INSERT INTO `dispatches` (`dispatch_id`, `disaster_id`, `agency_id`, `assigned_by`, `team_notes`, `dispatched_at`) VALUES
(1, 14, 1, 1, NULL, '2026-12-11 16:27:57');

-- --------------------------------------------------------

--
-- Table structure for table `messages`
--

CREATE TABLE `messages` (
  `message_id` int(11) NOT NULL,
  `disaster_id` int(11) NOT NULL,
  `sender_id` int(11) NOT NULL,
  `agency_id` int(11) DEFAULT NULL,
  `message_text` text NOT NULL,
  `sent_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `messages`
--

INSERT INTO `messages` (`message_id`, `disaster_id`, `sender_id`, `agency_id`, `message_text`, `sent_at`) VALUES
(1, 1, 1, 1, 'Peliyagoda Police unit has closed the old bridge road; DMC boats can access via New Kelani Bridge ramp.', '2026-12-08 09:07:22');

-- --------------------------------------------------------

--
-- Table structure for table `notification_logs`
--

CREATE TABLE `notification_logs` (
  `log_id` int(11) NOT NULL,
  `alert_id` int(11) DEFAULT NULL,
  `user_id` int(11) DEFAULT NULL,
  `channel` enum('SMS','EMAIL') NOT NULL,
  `recipient` varchar(150) NOT NULL,
  `status` enum('SENT','DRY_RUN','FAILED') NOT NULL,
  `provider` varchar(40) NOT NULL,
  `provider_response` text DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `notification_logs`
--

INSERT INTO `notification_logs` (`log_id`, `alert_id`, `user_id`, `channel`, `recipient`, `status`, `provider`, `provider_response`, `created_at`) VALUES
(1, 19, 3, 'SMS', '0710573634', 'DRY_RUN', 'textlk', 'Simulated in dry-run mode', '2026-12-21 14:24:09'),
(2, 19, 3, 'EMAIL', 'dularisandeepani7@gmail.com', 'DRY_RUN', 'gmail_smtp', 'Simulated in dry-run mode', '2026-12-21 14:24:09'),
(3, 19, 1, 'SMS', '0714722276', 'DRY_RUN', 'textlk', 'Simulated in dry-run mode', '2026-12-21 14:24:09'),
(4, 19, 1, 'EMAIL', 'sachinthakavindu707@gmail.com', 'DRY_RUN', 'gmail_smtp', 'Simulated in dry-run mode', '2026-12-21 14:24:09'),
(5, 20, 1, 'EMAIL', 'sachinthakavindu707@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 535-5.7.8 Username and Password not accepted. For more information, go to\n535 5.7.8  https://support.google.com/mail/?p=BadCredentials d9443c01a7336-2f73c617507sm19087055ad.76 - gsmtp', '2026-12-21 14:29:56'),
(6, 20, 3, 'SMS', '0710573634', 'SENT', 'textlk', '{\"status\":\"success\",\"message\":\"Your message was successfully delivered\",\"data\":{\"uid\":\"6b2937e38a1c0\",\"to\":\"94710573634\",\"from\":\"TextLKDemo\",\"message\":\"[DMEAS HIGH] AUTO EARLY WARNING: FLOOD Risk in Gampaha (Kelani River Basin) (Gampaha (Kelani River Basin), 15km): Test flood warning issued for the Yakkala area. | Safety: DMEAS system test - no action required.\",\"status\":\"Delivered\",\"cost\":\"2\",\"sms_count\":2}}', '2026-12-21 14:29:56'),
(7, 20, 1, 'SMS', '0714722276', 'SENT', 'textlk', '{\"status\":\"success\",\"message\":\"Your message was successfully delivered\",\"data\":{\"uid\":\"6b2937e404f7e\",\"to\":\"94714722276\",\"from\":\"TextLKDemo\",\"message\":\"[DMEAS HIGH] AUTO EARLY WARNING: FLOOD Risk in Gampaha (Kelani River Basin) (Gampaha (Kelani River Basin), 15km): Test flood warning issued for the Yakkala area. | Safety: DMEAS system test - no action required.\",\"status\":\"Delivered\",\"cost\":\"2\",\"sms_count\":2}}', '2026-12-21 14:29:56'),
(8, 20, 3, 'EMAIL', 'dularisandeepani7@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 535-5.7.8 Username and Password not accepted. For more information, go to\n535 5.7.8  https://support.google.com/mail/?p=BadCredentials 41be03b00d2f7-ce43c12c3e7sm773022a12.4 - gsmtp', '2026-12-21 14:29:57'),
(9, 21, 3, 'EMAIL', 'dularisandeepani7@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 535-5.7.8 Username and Password not accepted. For more information, go to\n535 5.7.8  https://support.google.com/mail/?p=BadCredentials d9443c01a7336-2f58a212449sm47554695ad.25 - gsmtp', '2026-12-21 14:41:50'),
(10, 21, 1, 'EMAIL', 'sachinthakavindu707@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 535-5.7.8 Username and Password not accepted. For more information, go to\n535 5.7.8  https://support.google.com/mail/?p=BadCredentials d9443c01a7336-2f7323c9782sm21571625ad.57 - gsmtp', '2026-12-21 14:41:51'),
(11, 22, 1, 'EMAIL', 'sachinthakavindu707@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 534-5.7.9 Application-specific password required. For more information, go to\n534 5.7.9  https://support.google.com/mail/?p=InvalidSecondFactor 98e67ed59e1d1-3bb75416c47sm7554986a91.13 - gsmtp', '2026-12-21 14:46:47'),
(12, 22, 3, 'EMAIL', 'dularisandeepani7@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 534-5.7.9 Application-specific password required. For more information, go to\n534 5.7.9  https://support.google.com/mail/?p=InvalidSecondFactor d9443c01a7336-2f598647f55sm45244515ad.72 - gsmtp', '2026-12-21 14:46:48'),
(13, 24, 1, 'EMAIL', 'sachinthakavindu707@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 534-5.7.9 Application-specific password required. For more information, go to\n534 5.7.9  https://support.google.com/mail/?p=InvalidSecondFactor d9443c01a7336-2f74e12be35sm15754045ad.68 - gsmtp', '2026-12-21 14:48:26'),
(14, 24, 3, 'EMAIL', 'dularisandeepani7@gmail.com', 'FAILED', 'gmail_smtp', 'Invalid login: 534-5.7.9 Application-specific password required. For more information, go to\n534 5.7.9  https://support.google.com/mail/?p=InvalidSecondFactor 98e67ed59e1d1-3bba0b0f367sm3000984a91.4 - gsmtp', '2026-12-21 14:48:27'),
(15, 25, 1, 'EMAIL', 'sachinthakavindu707@gmail.com', 'SENT', 'gmail_smtp', '{\"messageId\":\"<5b73315e-92c6-df47-5f6d-0128eebd7178@gmail.com>\",\"accepted\":[\"sachinthakavindu707@gmail.com\"]}', '2026-12-21 14:57:12'),
(16, 25, 3, 'EMAIL', 'dularisandeepani7@gmail.com', 'SENT', 'gmail_smtp', '{\"messageId\":\"<46e6c512-a488-8613-d466-197581d80c66@gmail.com>\",\"accepted\":[\"dularisandeepani7@gmail.com\"]}', '2026-12-21 14:57:13');

-- --------------------------------------------------------

--
-- Table structure for table `status_logs`
--

CREATE TABLE `status_logs` (
  `log_id` int(11) NOT NULL,
  `disaster_id` int(11) NOT NULL,
  `updated_by` int(11) NOT NULL,
  `old_status` varchar(30) DEFAULT NULL,
  `new_status` varchar(30) NOT NULL,
  `remarks` varchar(255) DEFAULT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `status_logs`
--

INSERT INTO `status_logs` (`log_id`, `disaster_id`, `updated_by`, `old_status`, `new_status`, `remarks`, `updated_at`) VALUES
(1, 1, 1, NULL, 'REPORTED', 'Initial disaster report submitted', '2026-12-07 18:01:17'),
(2, 1, 1, 'REPORTED', 'UNDER_INVESTIGATION', 'Gampaha DMC unit verifying water gauge levels', '2026-12-07 18:03:04'),
(3, 14, 1, 'UNDER_INVESTIGATION', 'DISPATCHED', 'Dispatched agency ID 1: No notes', '2026-12-11 16:27:57');

-- --------------------------------------------------------

--
-- Table structure for table `users`
--

CREATE TABLE `users` (
  `user_id` int(11) NOT NULL,
  `full_name` varchar(100) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password_hash` varchar(255) NOT NULL,
  `phone_number` varchar(20) NOT NULL,
  `role` enum('CIVILIAN','RESPONDER','OFFICER','ADMIN') DEFAULT 'CIVILIAN',
  `district` varchar(50) DEFAULT NULL,
  `latitude` decimal(10,8) DEFAULT NULL,
  `longitude` decimal(11,8) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

--
-- Dumping data for table `users`
--

INSERT INTO `users` (`user_id`, `full_name`, `email`, `password_hash`, `phone_number`, `role`, `district`, `latitude`, `longitude`, `created_at`) VALUES
(1, 'Kavindu Rathnayake', 'sachinthakavindu707@gmail.com', '$2b$10$rbzW3Eyk8giWeli8uyTtB.V.CscVlffkphFc8nymcDTIQR7BeZHbq', '0714722276', 'OFFICER', 'Gampaha', 7.08400000, 80.00980000, '2026-12-07 17:40:17'),
(3, 'Dulari Sandeepani', 'dularisandeepani7@gmail.com', 'PASTE_BCRYPT_HASH_HERE', '0710573634', 'CIVILIAN', 'Gampaha', 7.08595500, 80.03333000, '2026-12-21 14:00:09');

--
-- Indexes for dumped tables
--

--
-- Indexes for table `agencies`
--
ALTER TABLE `agencies`
  ADD PRIMARY KEY (`agency_id`);

--
-- Indexes for table `alerts`
--
ALTER TABLE `alerts`
  ADD PRIMARY KEY (`alert_id`),
  ADD KEY `disaster_id` (`disaster_id`);

--
-- Indexes for table `disasters`
--
ALTER TABLE `disasters`
  ADD PRIMARY KEY (`disaster_id`),
  ADD KEY `reported_by` (`reported_by`);

--
-- Indexes for table `dispatches`
--
ALTER TABLE `dispatches`
  ADD PRIMARY KEY (`dispatch_id`),
  ADD KEY `disaster_id` (`disaster_id`),
  ADD KEY `agency_id` (`agency_id`),
  ADD KEY `assigned_by` (`assigned_by`);

--
-- Indexes for table `messages`
--
ALTER TABLE `messages`
  ADD PRIMARY KEY (`message_id`),
  ADD KEY `disaster_id` (`disaster_id`),
  ADD KEY `sender_id` (`sender_id`),
  ADD KEY `agency_id` (`agency_id`);

--
-- Indexes for table `notification_logs`
--
ALTER TABLE `notification_logs`
  ADD PRIMARY KEY (`log_id`),
  ADD KEY `idx_alert_channel` (`alert_id`,`channel`);

--
-- Indexes for table `status_logs`
--
ALTER TABLE `status_logs`
  ADD PRIMARY KEY (`log_id`),
  ADD KEY `disaster_id` (`disaster_id`),
  ADD KEY `updated_by` (`updated_by`);

--
-- Indexes for table `users`
--
ALTER TABLE `users`
  ADD PRIMARY KEY (`user_id`),
  ADD UNIQUE KEY `email` (`email`);

--
-- AUTO_INCREMENT for dumped tables
--

--
-- AUTO_INCREMENT for table `agencies`
--
ALTER TABLE `agencies`
  MODIFY `agency_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=5;

--
-- AUTO_INCREMENT for table `alerts`
--
ALTER TABLE `alerts`
  MODIFY `alert_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=26;

--
-- AUTO_INCREMENT for table `disasters`
--
ALTER TABLE `disasters`
  MODIFY `disaster_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=16;

--
-- AUTO_INCREMENT for table `dispatches`
--
ALTER TABLE `dispatches`
  MODIFY `dispatch_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `messages`
--
ALTER TABLE `messages`
  MODIFY `message_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=2;

--
-- AUTO_INCREMENT for table `notification_logs`
--
ALTER TABLE `notification_logs`
  MODIFY `log_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=17;

--
-- AUTO_INCREMENT for table `status_logs`
--
ALTER TABLE `status_logs`
  MODIFY `log_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- AUTO_INCREMENT for table `users`
--
ALTER TABLE `users`
  MODIFY `user_id` int(11) NOT NULL AUTO_INCREMENT, AUTO_INCREMENT=4;

--
-- Constraints for dumped tables
--

--
-- Constraints for table `alerts`
--
ALTER TABLE `alerts`
  ADD CONSTRAINT `alerts_ibfk_1` FOREIGN KEY (`disaster_id`) REFERENCES `disasters` (`disaster_id`) ON DELETE CASCADE;

--
-- Constraints for table `disasters`
--
ALTER TABLE `disasters`
  ADD CONSTRAINT `disasters_ibfk_1` FOREIGN KEY (`reported_by`) REFERENCES `users` (`user_id`) ON DELETE CASCADE;

--
-- Constraints for table `dispatches`
--
ALTER TABLE `dispatches`
  ADD CONSTRAINT `dispatches_ibfk_1` FOREIGN KEY (`disaster_id`) REFERENCES `disasters` (`disaster_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `dispatches_ibfk_2` FOREIGN KEY (`agency_id`) REFERENCES `agencies` (`agency_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `dispatches_ibfk_3` FOREIGN KEY (`assigned_by`) REFERENCES `users` (`user_id`) ON DELETE CASCADE;

--
-- Constraints for table `messages`
--
ALTER TABLE `messages`
  ADD CONSTRAINT `messages_ibfk_1` FOREIGN KEY (`disaster_id`) REFERENCES `disasters` (`disaster_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `messages_ibfk_2` FOREIGN KEY (`sender_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `messages_ibfk_3` FOREIGN KEY (`agency_id`) REFERENCES `agencies` (`agency_id`) ON DELETE SET NULL;

--
-- Constraints for table `status_logs`
--
ALTER TABLE `status_logs`
  ADD CONSTRAINT `status_logs_ibfk_1` FOREIGN KEY (`disaster_id`) REFERENCES `disasters` (`disaster_id`) ON DELETE CASCADE,
  ADD CONSTRAINT `status_logs_ibfk_2` FOREIGN KEY (`updated_by`) REFERENCES `users` (`user_id`) ON DELETE CASCADE;
COMMIT;

/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
