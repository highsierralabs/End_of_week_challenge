# T75 · Rebuild the package from a clean dependency installation

Status: complete

Owns: plans/T75-reproducible-package.md, bounded optional package verification command under scripts/release if it adds a repeatable check

Depends on: T45, T46, T65, T67

## Goal

Verify the station that is about to ship can be recreated from the locked project alone, without relying on installed working-tree modules or the names of local build directories.

## Approach

Export the final tracked project source at the candidate revision to a fresh temporary directory with no node_modules. Install dependencies with npm ci, rebuild and compare the complete deployed file set, payload digests and offline manifest with the isolated, previously built station. Check for missing platform packages and unexpected package artifacts.

## Acceptance

Record source version, Node/npm versions, number of files, total bytes and composite SHA-256. Verify a clean lockfile install passes its own source checks and nested production smoke. Compare independent output paths byte-for-byte. The actual Linux Pages pipeline remains the Linux check.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The local candidate for EOWC-CHG-20261204-100 was independently exported to a new directory. A fresh npm ci installed 84 packages. Node 24.14.1 and npm 11.11.0 passed source checks and the desktop/touch production smoke. All 20 deployment files, including the generated worker and its integrity catalogue, matched byte for byte between the fresh install and existing isolated package. They totaled 829,296 bytes. The SHA-256 of sorted path/byte-count/SHA-256 objects encoded as compact JSON was 2967871349bfc3f81d388d454fe488fbb96f546a506f0f891439066abc0ba690. This comparison used two Windows paths and independent dependency trees.
