import { enterTestScope } from '../src/database/tenant-scope.testing';

// Unit tests run as a visitor of the main site, unless they say otherwise.
enterTestScope();
