import { logger } from '@user-office-software/duo-logger';
import dotenv from 'dotenv';
import express from 'express';
import { validate } from './utils/helper-functions';
import oracledb from 'oracledb';
import database from './db/database';
import { AddressInUseError } from './utils/customTypes';
import users, {
  FIRST_USER_ID,
  generateUserId,
  MAXIMUM_NUMBER_OF_USER_IDS,
} from './middlewares/users';
import heathCheck from './middlewares/heathCheck';
import { createUserDataSource, UserDataSource } from './datasources/userDataSource';

/**
 * Set this to dotenv.config() when running script in local non containerized environment
 */
if (process.env.TEST_SETUP_DOTENV_PATH) {
  dotenv.config({
    path: validate<string>(process.env.TEST_SETUP_DOTENV_PATH as string, 'TEST_SETUP_DOTENV_PATH'),
  });
}
{
  dotenv.config({
    path: `../.env`,
  });
}
async function startServer() {
  try {
    const db = await database();
    const port = process.env.PORT || 8100;
    const app = express();
    const connectionPool: oracledb.Pool = db.getConnectionPool();
    app.use(express.json());
    app.use(users(db.getConnectionPool()));
    app.use(heathCheck());
    const userDataSource: UserDataSource = await createUserDataSource(connectionPool);

    const shutdown = async (signal: string) => {
      logger.logInfo(`Received ${signal}, clearing user data`, {});
      try {
        await userDataSource.deleteUsersBetween(
          FIRST_USER_ID,
          FIRST_USER_ID - MAXIMUM_NUMBER_OF_USER_IDS
        );
        await db.closeConnectionPool();
      } catch (error) {
        logger.logException('Error while clearing user data on shutdown', error);
      } finally {
        process.exit(0);
      }
    };
    process.once('SIGTERM', () => void shutdown('SIGTERM'));
    process.once('SIGINT', () => void shutdown('SIGINT'));

    logger.logInfo('Clearing user data', {});
    await userDataSource.deleteUsersBetween(
      FIRST_USER_ID,
      FIRST_USER_ID - MAXIMUM_NUMBER_OF_USER_IDS
    );

    logger.logInfo('Pre create 500 users ', {});
    const userIdGenerator = generateUserId();
    const userIds: number[] = [];

    for (let index = 1; index <= 500; index++) {
      const userId = userIdGenerator.next().value;
      if (userId) {
        userIds.push(userId);
      }
    }
    const sessionIds = await userDataSource.createLoggedInUsers(userIds);
    console.log(`is this a fap process load test ? : ${process.env.FAP_PROCESS_LOAD_TEST}`);
    if (process.env.FAP_PROCESS_LOAD_TEST === 'true' && process.env.FAP_MEMBER_ROLE) {
      const reviewerUserIds = userIds.slice(0, 150); //hard-coded value is used to assign 150 users as fap members out of 500 users
      console.info(`the user ids going to be fap members will be ${reviewerUserIds}`);
      await userDataSource.assignRoleToUsers(reviewerUserIds, process.env.FAP_MEMBER_ROLE);
    }

    if (sessionIds.length > 0) {
      logger.logInfo('Created pre start up users', {
        number: sessionIds.length,
      });
    } else {
      logger.logException('Error starting server could not create users:', {});
      process.exit();
    }

    logger.logInfo('Stating server ...', {});
    app
      .listen(port, () => {
        logger.logInfo(`Listening on ${port}`, {});
      })
      .on('error', (error: AddressInUseError) => {
        // Type guard for EADDRINUSE errors
        if (error['code'] === 'EADDRINUSE') {
          logger.logException('Port already in use:', error);
        } else {
          logger.logException('Server error:', error);
        }
      });
  } catch (error) {
    logger.logException('Error while starting server', error);
  }
}

startServer();
