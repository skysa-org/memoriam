import { describeFailures } from '@skysa/client/testing';

import { dexieDevice } from './support/dexieDevice.js';
import { notHere, ONE_LIBRARY } from './support/notHere.js';

// Failures and blocked ops over this app's database and with its own
// scheduler: the suite the kit runs over the ports in memory
// (`scheduler.failures.test.ts`).
notHere({
	"asks a connection afresh where another source was synced during a cancel's hold": ONE_LIBRARY,
	'asks a connection afresh once another source has been synced in between': ONE_LIBRARY,
	'says nothing of what stood against one connection about the next': ONE_LIBRARY,
	'says nothing more of a connection no longer shown, whatever its server answers': ONE_LIBRARY,
});
describeFailures('over the app’s database', dexieDevice);
