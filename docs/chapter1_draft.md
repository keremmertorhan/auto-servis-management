# Chapter 1: Introduction

> **Thesis Title:** Design and Implementation of a Web-Based Management System for a Small Business  
> **Student:** Kerem Mert Orhan | No: 97337  
> **Supervisor:** dr Przemysław Żarnecki  
> **University:** WSB Merito University  
> **Field:** Software Development  

---

## 1.1 Background of the Study

In recent decades, the rapid advancement of information technology has fundamentally transformed the way businesses operate across all sectors. Digital tools have become essential instruments for improving operational efficiency, enhancing communication, and ensuring accurate data management. Despite this widespread digitalization, a significant portion of small and medium-sized enterprises (SMEs) continues to rely on manual, paper-based, or fragmented digital methods — such as spreadsheets, handwritten records, or disconnected email communication — to manage their daily operations.

This gap is particularly evident in automotive service workshops. Small car service businesses face unique operational challenges: managing customer relationships, tracking vehicle histories, scheduling appointments, assigning tasks to technicians, monitoring repair progress, and generating invoices — all simultaneously. When these processes are handled without a unified digital system, the likelihood of data inconsistency, scheduling conflicts, lost records, and poor customer communication increases significantly.

The lack of a purpose-built management system not only reduces operational efficiency but also negatively affects customer satisfaction and the overall competitiveness of the business. In an increasingly digital market, businesses that fail to adopt modern digital tools risk falling behind more tech-savvy competitors.

---

## 1.2 Problem Statement

Small automotive service workshops in particular face several recurring operational challenges that stem from the absence of a centralized information system:

- **Disorganized customer and vehicle records:** Customer data and vehicle service histories are often stored in paper files, physical notebooks, or basic spreadsheets. This makes it difficult to quickly retrieve information or identify returning customers and their vehicles.

- **Inefficient appointment and task management:** Without a scheduling system, service bookings are managed verbally or via phone calls, leading to double bookings, missed appointments, and poor workload distribution among technicians.

- **Lack of near-real-time service status tracking:** Workshop staff lack timely, shared visibility into the current status of a repair or service job without walking across the workshop floor or making phone calls.

- **Manual invoicing and financial tracking:** Invoices are often handwritten or created in basic word processors, making it difficult to maintain accurate financial records or generate business performance reports.

These problems collectively result in reduced productivity, poor customer experience, and limited business scalability.

---

## 1.3 Purpose and Objectives of the Study

The primary purpose of this project is to design and implement a web-based management system tailored to the operational needs of a small automotive service workshop. The system aims to centralize and digitize the core business processes of such a workshop, replacing manual and fragmented workflows with a unified, accessible, and user-friendly digital solution.

### General Objective

To develop a functional, modern, and secure web application that enables small car service businesses to efficiently manage their customers, vehicles, service jobs, and financial records through a single integrated platform.

### Specific Objectives

The following specific objectives have been identified to achieve the general goal:

1. To design and implement a **customer and vehicle management module** that stores and retrieves client profiles and vehicle service histories.
2. To develop a **service job tracking module** that allows staff to create, assign, and update the status of repair and maintenance orders.
3. To implement a **dashboard and reporting module** that provides near-real-time operational visibility (≤ 5-second status synchronization via polling, as justified in `docs/01-technology-stack.md`) and role-restricted financial summaries.
4. To design a **secure authentication and server-side RBAC system**, enforcing strict permission boundaries across **Administrator, Receptionist, and Technician** roles.
5. To build an **atomic invoice generation module** that issues immutable service invoices linked to completed jobs with concurrency protection.
6. To evaluate the developed system quantitatively against defined functional and non-functional requirements — including response-time benchmarking, concurrency safety tests, and automated UAT/RBAC verification.

---

## 1.4 Scope of the Study

This project focuses on the design and implementation of a web-based management system intended for use within a single small automotive service workshop. The system is accessible via a standard web browser and does not require any native mobile application installation.

**Within the scope of this project:**

- Design and development of a full-stack web application including frontend interface, backend logic, and relational database.
- Implementation of modules for customer management, vehicle management, service order management, invoicing, and operational dashboard.
- Role-based user access enforcing server-side permissions (**Administrator, Receptionist, and Technician**).
- Basic reporting functionality (daily and monthly service summaries).
- Deployment of a working prototype for demonstration and evaluation purposes.

**Outside the scope of this project:**

- Integration with third-party automotive parts inventory systems or supplier APIs.
- Native mobile application (iOS/Android) development.
- Advanced accounting or tax management features.
- Multi-branch or franchise management capabilities.
- Customer-facing portal or online appointment booking by end customers.

The decision to limit the scope in this manner was made to ensure that the system remains achievable within the timeframe of the project while still addressing the core operational needs identified in the problem statement.

---

## 1.5 Significance of the Study

This project carries practical and academic significance on multiple levels.

From a **practical standpoint**, the developed system provides a real, deployable solution for a type of business that is extremely common yet often underserved by commercial software — many existing solutions are either too expensive, overly complex, or not tailored to the specific workflows of small workshops. The system developed in this project is intended to be simple, intuitive, and immediately useful.

From an **academic standpoint**, this work demonstrates the application of core software engineering principles — including requirements analysis, system design, database modeling, full-stack web development, and user interface design — in the context of a realistic business problem. It serves as a practical exercise in applying the theoretical knowledge acquired during the course of study in the Software Development program at WSB Merito University.

---

## 1.6 Structure of the Thesis

The remainder of this thesis is organized as follows:

- **Chapter 2** provides a review of the relevant theoretical background, including an overview of web application architectures, modern JavaScript frameworks, relational databases, and existing business management software solutions.
- **Chapter 3** covers the analysis and design of the proposed system, including requirements specification, system architecture, database design, and user interface prototypes.
- **Chapter 4** presents the implementation of the system, detailing the development process, technology stack decisions, key code components, and screenshots of the working application.
- **Chapter 5** concludes the thesis with a summary of achievements, a discussion of limitations encountered during development, and recommendations for future improvements.

---

*This revised Chapter 1 draft has been aligned with the architectural, database, security, and quantitative evaluation specifications documented in `docs/01-technology-stack.md` through `docs/05-test-and-evaluation-plan.md`.*
