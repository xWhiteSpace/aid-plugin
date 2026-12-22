# Engineering stages

Based on the process names of Automotive SPICE® 4.1. Rows are in display order.
Work may start in any stage at any time.
These defaults use only those process ids and names. They are not a claim of compliance or of a capability level.
Source: https://vda-qmc.de/wp-content/uploads/2026/09/Automotive-SPICE-PAM-v41.pdf

## Stages
| Id | Name | Teams | Records | Colour | Was |
|---|---|---|---|---|---|
| SYS.1 | Requirements Elicitation | requirements | USR* | violet | |
| SYS.2 | System Requirements Analysis | requirements | REQ | violet | |
| SYS.3 | System Architectural Design | design | FNC, API, CMP, INT | blue | |
| SWE.1 | Software Requirements Analysis | requirements | REQ* | violet | |
| SWE.2 | Software Architectural Design | design | FNC*, API*, CMP*, INT* | blue | |
| SWE.3 | Software Detailed Design and Unit Construction | build, design | UNT* | teal | |
| SWE.4 | Software Unit Verification | verification | TST:unit* | green | |
| SWE.5 | Software Component Verification and Integration Verification | verification | TST:integration* | green | |
| SWE.6 | Software Verification | verification | TST:system* | green | |
| SYS.4 | System Integration and Integration Verification | verification | TST:integration | green | |
| SYS.5 | System Verification | verification | TST:system | green | |
| VAL.1 | Validation | verification | TST:acceptance* | green | |

## Not in use
Move a row up to use it.
| Id | Name | Teams | Records | Colour | Was |
|---|---|---|---|---|---|
| HWE.1 | Hardware Requirements Analysis | | | orange | |
| HWE.2 | Hardware Design | | | orange | |
| HWE.3 | Verification against Hardware Design | | | orange | |
| HWE.4 | Verification against Hardware Requirements | | | orange | |
| MLE.1 | Machine Learning Requirements Analysis | | | pink | |
| MLE.2 | Machine Learning Architecture | | | pink | |
| MLE.3 | Machine Learning Training | | | pink | |
| MLE.4 | Machine Learning Model Testing | | | pink | |

## Descriptions
SYS.1: Gather what stakeholders need from the product.
SYS.2: Write the system requirements that follow from those needs.
SYS.3: Split the system into parts and the connections between them.
SWE.1: Write the software requirements that follow from the system design.
SWE.2: Shape the software structure, its parts, and their interfaces.
SWE.3: Detail each software unit and construct it.
SWE.4: Check each software unit against its detailed design.
SWE.5: Check software components and how they work together.
SWE.6: Check the finished software against the software requirements.
SYS.4: Put system parts together and check that integration.
SYS.5: Check the finished system against the system requirements.
VAL.1: Check that the product meets its intended use.
HWE.1: Write the hardware requirements that follow from the system design.
HWE.2: Shape the hardware design.
HWE.3: Check the hardware against its design.
HWE.4: Check the hardware against its requirements.
MLE.1: Write the machine-learning requirements.
MLE.2: Shape the machine-learning architecture.
MLE.3: Train the machine-learning model.
MLE.4: Test the trained machine-learning model.
