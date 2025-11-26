import * as core from '@actions/core';
import { SNSClient } from '@aws-sdk/client-sns';
import {
  createTopic,
  TopicConfig
} from './sns';

async function run(): Promise<void> {
  try {
    // Get inputs
    const topicName = core.getInput('topic-name', { required: true });
    const topicTypeStr = core.getInput('topic-type') || 'standard';
    const skipIfExistsStr = core.getInput('skip-if-exists') || 'false';
    const displayName = core.getInput('display-name') || undefined;
    const contentBasedDeduplicationStr = core.getInput('content-based-deduplication') || 'false';
    const tags = core.getInput('tags') || undefined;
    const kmsMasterKeyId = core.getInput('kms-master-key-id') || undefined;

    core.info('AWS SNS Create Topic');
    core.info(`Topic Name: ${topicName}`);

    // Early validation: Check topic name is not empty
    if (!topicName || topicName.trim().length === 0) {
      throw new Error('topic-name cannot be empty');
    }

    // Validate and parse topic type
    if (topicTypeStr !== 'standard' && topicTypeStr !== 'fifo') {
      throw new Error(`Invalid topic-type: "${topicTypeStr}". Must be "standard" or "fifo".`);
    }
    const topicType = topicTypeStr as 'standard' | 'fifo';

    // Early validation: FIFO topic name must end with .fifo
    if (topicType === 'fifo' && !topicName.endsWith('.fifo')) {
      throw new Error(
        `FIFO topic name must end with .fifo suffix (got "${topicName}"). ` +
        `Did you mean "${topicName}.fifo"? Or set topic-type to "standard".`
      );
    }

    // Early validation: Standard topic name must not end with .fifo
    if (topicType === 'standard' && topicName.endsWith('.fifo')) {
      throw new Error(
        `Standard topic name must not end with .fifo suffix (got "${topicName}"). ` +
        `Either remove the .fifo suffix or set topic-type to "fifo".`
      );
    }

    // Parse boolean values
    const skipIfExists = skipIfExistsStr.toLowerCase() === 'true';
    const contentBasedDeduplication = contentBasedDeduplicationStr.toLowerCase() === 'true';

    // Create SNS client (uses AWS credentials from environment)
    const client = new SNSClient({});

    // Build configuration
    const config: TopicConfig = {
      topicName,
      topicType,
      skipIfExists,
      displayName,
      contentBasedDeduplication,
      tags,
      kmsMasterKeyId
    };

    // Create topic
    const result = await createTopic(client, config);

    // Handle result
    if (!result.success) {
      throw new Error(result.error || 'Failed to create topic');
    }

    // Set outputs
    if (result.topicArn) {
      core.setOutput('topic-arn', result.topicArn);
    }

    if (result.created !== undefined) {
      core.setOutput('created', String(result.created));
    }

    // Summary
    core.info('');
    core.info('='.repeat(50));
    if (result.created) {
      core.info('Topic created successfully');
    } else {
      core.info('Topic already exists (skip-if-exists enabled)');
    }
    if (result.topicArn) {
      core.info(`Topic ARN: ${result.topicArn}`);
    }
    core.info('='.repeat(50));

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    core.setFailed(errorMessage);
  }
}

run();
